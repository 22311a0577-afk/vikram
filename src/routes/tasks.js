const express = require('express');
const { z } = require('zod');
const { prisma } = require('../db');
const { authenticate, requireProjectAccess } = require('../auth');

const router = express.Router();

const taskCreateSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional().nullable(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

const taskUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).optional().nullable(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

async function ensureAssigneeIsMember(projectId, assigneeId) {
  if (!assigneeId) return;

  // Project owner and global admins are always assignable, even if not
  // explicitly listed in ProjectMember.
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { ownerId: true },
  });
  if (project && project.ownerId === assigneeId) return;

  const assignee = await prisma.user.findUnique({
    where: { id: assigneeId },
    select: { role: true },
  });
  if (assignee && assignee.role === 'ADMIN') return;

  const m = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: assigneeId } },
  });
  if (!m) {
    const err = new Error('Assignee must be a project member. Ask an admin/owner to add them to the project first.');
    err.status = 400;
    throw err;
  }
}

// Create task (any project member)
router.post('/', authenticate, requireProjectAccess, async (req, res, next) => {
  try {
    const data = taskCreateSchema.parse(req.body);
    await ensureAssigneeIsMember(data.projectId, data.assigneeId || null);
    const task = await prisma.task.create({
      data: {
        projectId: data.projectId,
        title: data.title,
        description: data.description || null,
        status: data.status || 'TODO',
        priority: data.priority || 'MEDIUM',
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        assigneeId: data.assigneeId || null,
        creatorId: req.user.id,
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
      },
    });
    res.status(201).json({ task });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// List tasks visible to user (across projects). Supports filters.
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { status, assigneeId, projectId, overdue, mine } = req.query;

    const projectFilter =
      req.user.role === 'ADMIN'
        ? {}
        : { OR: [{ ownerId: req.user.id }, { members: { some: { userId: req.user.id } } }] };

    const where = { project: projectFilter };
    if (status) where.status = status;
    if (projectId) where.projectId = projectId;
    if (assigneeId) where.assigneeId = assigneeId;
    if (mine === 'true') where.assigneeId = req.user.id;
    if (overdue === 'true') {
      where.dueDate = { lt: new Date() };
      where.status = { not: 'DONE' };
    }

    const tasks = await prisma.task.findMany({
      where,
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

// Update task (member of project; only owner/admin or creator/assignee can edit)
router.patch('/:id', authenticate, async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: { project: { include: { members: true } } },
    });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const isAdmin = req.user.role === 'ADMIN';
    const isOwner = task.project.ownerId === req.user.id;
    const isMember = task.project.members.some((m) => m.userId === req.user.id);
    if (!isAdmin && !isOwner && !isMember) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const data = taskUpdateSchema.parse(req.body);

    // Members who are not creator/assignee/owner/admin can only update status
    const canEditAll =
      isAdmin || isOwner || task.creatorId === req.user.id || task.assigneeId === req.user.id;
    if (!canEditAll) {
      const allowed = { status: data.status };
      if (!allowed.status) return res.status(403).json({ error: 'Only status can be updated' });
      const updated = await prisma.task.update({
        where: { id: task.id },
        data: { status: allowed.status },
      });
      return res.json({ task: updated });
    }

    if (data.assigneeId !== undefined) {
      await ensureAssigneeIsMember(task.projectId, data.assigneeId);
    }

    const updated = await prisma.task.update({
      where: { id: task.id },
      data: {
        ...data,
        dueDate: data.dueDate === undefined ? undefined : data.dueDate ? new Date(data.dueDate) : null,
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
      },
    });
    res.json({ task: updated });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: err.errors });
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// Delete task (admin/owner/creator)
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: { project: true },
    });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const isAdmin = req.user.role === 'ADMIN';
    const isOwner = task.project.ownerId === req.user.id;
    if (!isAdmin && !isOwner && task.creatorId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    await prisma.task.delete({ where: { id: task.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Dashboard summary for current user
router.get('/dashboard/summary', authenticate, async (req, res, next) => {
  try {
    const projectFilter =
      req.user.role === 'ADMIN'
        ? {}
        : { OR: [{ ownerId: req.user.id }, { members: { some: { userId: req.user.id } } }] };

    const baseWhere = { project: projectFilter };
    const now = new Date();

    const [total, todo, inProgress, done, overdue, mine] = await Promise.all([
      prisma.task.count({ where: baseWhere }),
      prisma.task.count({ where: { ...baseWhere, status: 'TODO' } }),
      prisma.task.count({ where: { ...baseWhere, status: 'IN_PROGRESS' } }),
      prisma.task.count({ where: { ...baseWhere, status: 'DONE' } }),
      prisma.task.count({
        where: { ...baseWhere, dueDate: { lt: now }, status: { not: 'DONE' } },
      }),
      prisma.task.count({ where: { ...baseWhere, assigneeId: req.user.id } }),
    ]);

    const projectsCount = await prisma.project.count({ where: projectFilter });

    res.json({
      summary: { total, todo, inProgress, done, overdue, assignedToMe: mine, projects: projectsCount },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
