import { z } from "zod";

export const authEmailSchema = z.string().trim().pipe(z.email());
