// See SPEC 8.2
import { Router } from 'express';
import { aiInfo } from '../ai';
import { route } from '../http';

export const aiRouter = Router();

/** `{mode, model, available, privacyNote}` for the AI badge and the About AI page. */
aiRouter.get(
  '/ai/info',
  route(() => aiInfo()),
);
