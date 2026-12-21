const express = require('express');
const { adminLogin, employeeLogin, getCurrentProfile, updateCurrentProfile } = require('../controllers/authController');
const { authMiddleware, requireAdmin } = require('../middleware/authMiddleware');
const upload = require('../middleware/upload');

const router = express.Router();

router.post('/admin-login', adminLogin);
router.post('/employee-login', employeeLogin);
router.get('/admin-session', authMiddleware, requireAdmin, (req, res) => {
  return res.json({
    authenticated: true,
    user: {
      id: String(req.user.id),
      name: req.user.name || 'Admin',
      email: req.user.email || '',
      role: 'admin',
    },
  });
});
router.get('/me', authMiddleware, getCurrentProfile);
router.put('/me', authMiddleware, upload.single('profilePhoto'), updateCurrentProfile);

module.exports = router;
