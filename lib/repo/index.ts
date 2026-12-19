import { DEMO_MODE } from '../config'
import { demoRepo } from './demoRepo'
import { supabaseRepo } from './supabaseRepo'
import type { Repo } from './types'

export const repo: Repo = DEMO_MODE ? demoRepo : supabaseRepo
export type { Repo, Snapshot } from './types'
