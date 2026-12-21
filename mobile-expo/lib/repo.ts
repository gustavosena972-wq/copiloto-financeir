import { isDemo } from './mode';
import { demoRepo } from './repo-demo';
import { supabaseRepo } from './repo-supabase';
import type { Repo } from './types';

/** The data source for the current session: sample data in the demo, Supabase otherwise. */
export const repo = (): Repo => (isDemo() ? demoRepo : supabaseRepo);
