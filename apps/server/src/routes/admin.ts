import { Router } from 'express';
import { organizerIdle } from '../domain/organizer';
import { route } from '../http';
import { broadcastReset } from '../realtime';
import { store } from '../store';

export const adminRouter = Router();

/** "Reset demo": back to the seeded data; every open tab reloads. */
adminRouter.post(
  '/admin/reset',
  route(async () => {
    await organizerIdle();
    store.reset();
    broadcastReset();
    return { ok: true };
  }),
);
