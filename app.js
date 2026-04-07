const express = require('express');
const mysql = require('mysql2');
const session = require('express-session');
const path = require('path');
const multer = require('multer');
const app = express();

// --- 1. KONFIGURASI MULTER (PENYIMPANAN FOTO) ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/uploads/'); 
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// --- 2. KONFIGURASI DASAR & SESSION ---
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public')); 
app.use(session({
    secret: 'turngoods-2026-abiyu-key',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// --- 3. KONEKSI DATABASE ---
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'turngoods_db'
});

db.connect((err) => {
    if (err) console.error('❌ Gagal koneksi database:', err.message);
    else console.log('✅ Database TurnGoods Aktif!');
});

// --- 4. MIDDLEWARE AUTH ---
const isAuth = (req, res, next) => {
    if (req.session.user) return next();
    res.redirect('/login');
};

// --- 5. ROUTES: AUTH ---
app.get('/', (req, res) => {
    if (req.session.user) return res.redirect('/' + req.session.user.role);
    res.redirect('/login');
});

app.get('/login', (req, res) => {
    res.render('customer/login');
});

app.post('/login', (req, res) => {
    const { username, password, role } = req.body;
    db.query('SELECT * FROM users WHERE username = ? AND password = ? AND role = ?', [username, password, role], (err, results) => {
        if (err) return res.status(500).send("Error Database");
        if (results && results.length > 0) {
            req.session.user = results[0];
            res.redirect('/' + results[0].role);
        } else {
            res.redirect('/login?error=failed');
        }
    });
});

app.get('/register', (req, res) => res.render('customer/register'));

app.post('/register', (req, res) => {
    const { full_name, username, password, phone } = req.body;
    db.query('INSERT INTO users (full_name, username, password, role, phone) VALUES (?, ?, ?, "customer", ?)', 
    [full_name, username, password, phone], (err) => {
        if (err) return res.status(500).send("Gagal Register.");
        res.redirect('/login?success=true');
    });
});

// --- 6. ROUTES: CUSTOMER (DASHBOARD & AJUKAN) ---
app.get('/customer', isAuth, (req, res) => {
    db.query("SELECT * FROM returns WHERE user_id = ? ORDER BY updated_at DESC", [req.session.user.user_id], (err, results) => {
        res.render('customer/dashboard', { returns: results || [], user: req.session.user });
    });
});

app.post('/customer/ajukan', isAuth, upload.single('product_image'), (req, res) => {
    const { product_id, purchase_code, pickup_address } = req.body;
    const product_image = req.file ? req.file.filename : null;
    const rma_id = "RMA-" + Date.now().toString().slice(-6);
    const user_id = req.session.user.user_id;

    const query = "INSERT INTO returns (rma_id, user_id, product_id, product_image, purchase_code, pickup_address, status) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')";
    db.query(query, [rma_id, user_id, product_id, product_image, purchase_code, pickup_address], (err) => {
        if (err) {
            console.error(err);
            return res.status(500).send("Gagal Simpan Data!");
        }
        res.redirect('/customer');
    });
});

// --- 7. ROUTES: STAFF ---
app.get('/staff', isAuth, (req, res) => {
    db.query("SELECT * FROM returns WHERE status = 'PENDING' ORDER BY updated_at ASC", (err, results) => {
        res.render('staff/dashboard', { returns: results || [], user: req.session.user });
    });
});

// --- 8. ROUTES: KURIR ---
app.get('/kurir', isAuth, (req, res) => {
    const query = `
        SELECT r.*, u.full_name, u.phone 
        FROM returns r JOIN users u ON r.user_id = u.user_id 
        WHERE r.status IN ('APPROVED', 'PICKING_UP', 'IN_TRANSIT')`;
    db.query(query, (err, results) => {
        res.render('kurir/dashboard', { returns: results || [], user: req.session.user });
    });
});

// --- 9. LOGIKA UPDATE STATUS ---
app.post('/admin/update-status', isAuth, (req, res) => {
    const { rma_id, status } = req.body;
    let timeSql = status === 'PICKING_UP' ? ", pickup_start_at = NOW()" : status === 'ARRIVED' ? ", arrived_at = NOW()" : "";
    db.query(`UPDATE returns SET status = ?, updated_at = NOW() ${timeSql} WHERE rma_id = ?`, [status, rma_id], (err) => {
        res.redirect('/' + req.session.user.role);
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// --- 10. JALANKAN SERVER ---
app.listen(3000, () => {
    console.log('🚀 Server Berjalan: http://localhost:3000');
});
