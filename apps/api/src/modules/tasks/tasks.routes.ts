import { Router } from 'express';
import {
  createSubtaskSchema,
  createTaskSchema,
  listTasksQuery,
  moveTaskSchema,
  updateSubtaskSchema,
  updateTaskSchema,
} from '@taskflow/shared';
import { route } from '../../lib/route.js';
import * as svc from './tasks.service.js';
import { taskActivity } from '../activity/activity.service.js';

export const tasksRouter = Router();
const tag = 'Tasks';

route(tasksRouter, 'get', '/projects/:projectId/tasks', {
  summary: 'List tasks with filters (status, priority, assignee, label, due range, search)',
  tag,
  query: listTasksQuery,
  handler: ({ userId, params, query }) => svc.listTasks(userId, params.projectId!, query),
});
route(tasksRouter, 'post', '/projects/:projectId/tasks', {
  summary: 'Create a task',
  tag,
  body: createTaskSchema,
  handler: ({ userId, params, body }) => svc.createTask(userId, params.projectId!, body),
});
route(tasksRouter, 'get', '/tasks/:taskId', {
  summary: 'Task detail with subtasks and labels',
  tag,
  handler: ({ userId, params }) => svc.getTask(userId, params.taskId!),
});
route(tasksRouter, 'patch', '/tasks/:taskId', {
  summary: 'Update task fields (assignment, status, dates, labels, archive)',
  tag,
  body: updateTaskSchema,
  handler: ({ userId, params, body }) => svc.updateTask(userId, params.taskId!, body),
});
route(tasksRouter, 'post', '/tasks/:taskId/move', {
  summary: 'Move a task to a column/position (board drag and drop)',
  tag,
  status: 200,
  body: moveTaskSchema,
  handler: ({ userId, params, body }) => svc.moveTask(userId, params.taskId!, body),
});
route(tasksRouter, 'delete', '/tasks/:taskId', {
  summary: 'Delete a task permanently (project manager or reporter)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.deleteTask(userId, params.taskId!),
});
route(tasksRouter, 'get', '/tasks/:taskId/activity', {
  summary: 'Task history',
  tag,
  handler: ({ userId, params }) => taskActivity(userId, params.taskId!),
});
route(tasksRouter, 'post', '/tasks/:taskId/subtasks', {
  summary: 'Add a subtask',
  tag: 'Subtasks',
  body: createSubtaskSchema,
  handler: ({ userId, params, body }) => svc.createSubtask(userId, params.taskId!, body.title),
});
route(tasksRouter, 'patch', '/subtasks/:subtaskId', {
  summary: 'Update a subtask',
  tag: 'Subtasks',
  body: updateSubtaskSchema,
  handler: ({ userId, params, body }) => svc.updateSubtask(userId, params.subtaskId!, body),
});
route(tasksRouter, 'delete', '/subtasks/:subtaskId', {
  summary: 'Delete a subtask',
  tag: 'Subtasks',
  status: 204,
  handler: ({ userId, params }) => svc.deleteSubtask(userId, params.subtaskId!),
});
