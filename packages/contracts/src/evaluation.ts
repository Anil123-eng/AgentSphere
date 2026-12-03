import { z } from 'zod';
import { uuidSchema } from './common.js';

export const evalStatusSchema = z.enum(['running', 'completed', 'failed']);

export const createEvalDatasetSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(''),
});

export const updateEvalDatasetSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict();

export const evalDatasetParamSchema = z.object({ id: uuidSchema });

export const createEvalCaseSchema = z.object({
  input: z.string().trim().min(1).max(10_000),
  expectedOutput: z.string().trim().max(10_000).optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export const evalCaseParamSchema = z.object({ id: uuidSchema });

export const startEvalRunSchema = z.object({
  datasetId: uuidSchema,
  agentId: uuidSchema,
});

export const evalRunParamSchema = z.object({ id: uuidSchema });

export interface EvalDataset {
  id: string;
  name: string;
  description: string;
  caseCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface EvalCase {
  id: string;
  input: string;
  expectedOutput: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface EvalRun {
  id: string;
  datasetId: string;
  datasetName: string;
  agentId: string;
  agentName: string;
  status: z.infer<typeof evalStatusSchema>;
  totalCases: number;
  passedCases: number;
  createdAt: string;
  completedAt: string | null;
}

export interface EvalResult {
  id: string;
  evalCaseId: string;
  caseInput: string;
  expectedOutput: string | null;
  actualOutput: string | null;
  score: number;
  passed: boolean;
  createdAt: string;
}

export type CreateEvalDatasetInput = z.infer<typeof createEvalDatasetSchema>;
export type UpdateEvalDatasetInput = z.infer<typeof updateEvalDatasetSchema>;
export type CreateEvalCaseInput = z.infer<typeof createEvalCaseSchema>;
export type StartEvalRunInput = z.infer<typeof startEvalRunSchema>;
