const express = require('express');
const { z } = require('zod');
const { prisma } = require('../db');
const { authenticate, requireProjectAccess } = require('../auth');

const router = express.Router();

const projectSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional().nullable(),
});

// Create project — any authenticated user can create; creator becomes owner & member.
router.post('/', authenticate, async (req, res, next) => {
  try {
    const data = projectSchema.parse(req.body);
    const project = await prisma.project.create({
      data: {
        name: data.name,
        description: data.description || null,
        ownerId: req.user.id,
        members: { create: [{ userId: req.user.id }] },
      },
      include: { members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } } },
    });
    res.status(201).json({ project });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    next(err);
  }
});

// List projects the user can see (own/member, or all if ADMIN)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const where =
      req.user.role === 'ADMIN'
        ? {}
        : { OR: [{ ownerId: req.user.id }, { members: { some: { userId: req.user.id } } }] };

    const projects = await prisma.project.findMany({
      where,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { tasks: true, members: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

// Get one project
router.get('/:id', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } },
        tasks: {
          include: {
            assignee: { select: { id: true, name: true, email: true } },
            creator: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

// Update project (owner or admin only)
router.patch('/:id', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    if (!req.isProjectAdmin) return res.status(403).json({ error: 'Only owner/admin can update' });
    const data = projectSchema.partial().parse(req.body);
    const project = await prisma.project.update({ where: { id: req.params.id }, data });
    res.json({ project });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    next(err);
  }
});

// Delete project (owner or admin)
router.delete('/:id', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    if (!req.isProjectAdmin) return res.status(403).json({ error: 'Only owner/admin can delete' });
    await prisma.project.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Add member to project (owner/admin)
const memberSchema = z.object({ userId: z.string().min(1) });

router.post('/:id/members', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    if (!req.isProjectAdmin) return res.status(403).json({ error: 'Only owner/admin can add members' });
    const { userId } = memberSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    try {
      await prisma.projectMember.create({ data: { projectId: req.params.id, userId } });
    } catch (e) {
      if (e.code === 'P2002') return res.status(409).json({ error: 'User already a member' });
      throw e;
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    next(err);
  }
});

router.delete('/:id/members/:userId', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    if (!req.isProjectAdmin) return res.status(403).json({ error: 'Only owner/admin can remove members' });
    if (req.params.userId === req.project.ownerId) {
      return res.status(400).json({ error: 'Cannot remove project owner' });
    }
    await prisma.projectMember.deleteMany({
      where: { projectId: req.params.id, userId: req.params.userId },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
