const express = require('express');
const router = express.Router();

const {
  getStatistics,
  getReports,
  updateReport,
  deleteReport,
  getReviews,
  removeReview,
  getWebsites,
  updateWebsite,
  getInsights,
} = require('../controllers/adminController');

const { authenticateUser, requireRole } = require('../middleware/auth');

// All admin routes require authentication AND the ADMIN role
// Apply both middleware to the entire admin router at once
router.use(authenticateUser, requireRole('ADMIN'));

// Dashboard statistics
router.get('/statistics', getStatistics);

// Reports management
router.get('/reports', getReports);
router.patch('/reports/:id', updateReport);
router.delete('/reports/:id', deleteReport);

// Reviews management
router.get('/reviews', getReviews);
router.delete('/reviews/:id', removeReview);

// Websites management
router.get('/websites', getWebsites);
router.patch('/websites/:id', updateWebsite);

// Analytics insights
router.get('/insights', getInsights);

module.exports = router;
