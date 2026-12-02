import { Router } from 'express';
import { login, miSesion, crearUsuario, obtenerTodos, obtenerPorId, actualizarUsuario, desactivarUsuario, activarUsuario, eliminarUsuario } from './usuario.controller.js';
import { protectRoute, requireRole } from '../middleware/roleAuth.middleware.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { limiteDeLoginPorIp } from '../middleware/login-limit.middleware.js';
import { config } from '../shared/config.js';

const usuarioRouter = Router();

// Login - público, con límite de intentos fallidos por IP (y por usuario, en el service)
usuarioRouter.post('/login', limiteDeLoginPorIp(config.loginLimitePorIp), asyncHandler(login));

// Sesión actual - cualquier usuario logueado. Va antes de /:id para que "me" no se tome como un id
usuarioRouter.get('/me', protectRoute, asyncHandler(miSesion));

// Gestión de usuarios - solo admin
usuarioRouter.post('/', protectRoute, requireRole('admin'), asyncHandler(crearUsuario));
usuarioRouter.get('/', protectRoute, requireRole('admin'), asyncHandler(obtenerTodos));
usuarioRouter.get('/:id', protectRoute, requireRole('admin'), asyncHandler(obtenerPorId));
usuarioRouter.patch('/:id/desactivar', protectRoute, requireRole('admin'), asyncHandler(desactivarUsuario));
usuarioRouter.patch('/:id/activar', protectRoute, requireRole('admin'), asyncHandler(activarUsuario));
usuarioRouter.patch('/:id', protectRoute, requireRole('admin'), asyncHandler(actualizarUsuario));
usuarioRouter.delete('/:id', protectRoute, requireRole('admin'), asyncHandler(eliminarUsuario));

export { usuarioRouter };
