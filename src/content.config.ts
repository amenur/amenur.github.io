import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const thoughts = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/thoughts' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    dateLabel: z.string().optional(),
    summary: z.string(),
    lang: z.enum(['en', 'es']).default('es'),
    draft: z.boolean().default(false),
  }),
});

export const collections = { thoughts };
