import { z } from 'zod';

export const loginBodySchema = z.object({
  email: z.string().trim().min(3).max(320),
  password: z.string().min(1).max(256),
});

export const forgotPasswordBodySchema = z.object({ email: z.string().trim().min(3).max(320) });

const passwordRule = z.string().min(6, 'Use at least 6 characters').max(128);

export const acceptInviteBodySchema = z.object({ token: z.string().min(20).max(200), password: passwordRule });
export const resetPasswordBodySchema = z.object({ token: z.string().min(20).max(200), password: passwordRule });
export const changePasswordBodySchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: passwordRule });
