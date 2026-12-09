import { Router } from 'express';
import { createCommentSchema } from '@taskflow/shared';
import { route } from '../../lib/route.js';
import * as svc from './comments.service.js';

export const commentsRouter = Router();
const tag = 'Comments';

route(commentsRouter, 'get', '/tasks/:taskId/comments', {
  summary: 'Task comments (oldest first; deleted comments have empty body)',
  tag,
  handler: ({ userId, params }) => svc.listComments(userId, params.taskId!),
});
route(commentsRouter, 'post', '/tasks/:taskId/comments', {
  summary: 'Add a comment; @[Name](userId) mentions notify members',
  tag,
  body: createCommentSchema,
  handler: ({ userId, params, body }) => svc.createComment(userId, params.taskId!, body.body),
});
route(commentsRouter, 'patch', '/comments/:commentId', {
  summary: 'Edit own comment',
  tag,
  body: createCommentSchema,
  handler: ({ userId, params, body }) => svc.updateComment(userId, params.commentId!, body.body),
});
route(commentsRouter, 'delete', '/comments/:commentId', {
  summary: 'Delete comment (author or project manager)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.deleteComment(userId, params.commentId!),
});
