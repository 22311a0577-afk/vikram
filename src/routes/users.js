const express = require('express');
const { z } = require('zod');
const { prisma } = require('../db');
const { authenticate, requireRole } = require('../auth');

const router = express.Router();

// List all users (for assigning tasks / adding members). Any authenticated user.
router.get('/', authenticate, async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

// Admin only: change a user's role
const roleSchema = z.object({ role: z.enum(['ADMIN', 'MEMBER']) });

router.patch('/:id/role', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { role } = roleSchema.parse(req.body);
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: { role },
      select: { id: true, email: true, name: true, role: true },
    });
    res.json({ user });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    next(err);
  }
});

module.exports = router;
