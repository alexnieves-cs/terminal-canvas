/** M1130. The lead's judgment, and the one door to it. */
export { checkProblem, provesNothing, repoChecks, typedCheckProblem, type RepoChecks } from './checks'
export { LEAD_GOAL_MAX, LEAD_SCHEMA, LEAD_SYSTEM_PROMPT, LEAD_TASKS_MAX, leadPrompt, parseLeadReply, planFromWords, readPlan, reworded, widthOf, withTypedCheck, type LeadContext, type LeadPlan, type LeadPlanRequest, type LeadPlanResult, type LeadTask } from './plan'
export { freeHands, freshName, growCap, makeLeadMoves, newTeammate, openRoom, tasksOf, TEAM_MAX, TEAM_MIN, teamCap, teamSizeFor, type LeadHand, type LeadMove, type NewTask, type Opening, type OpeningInput } from './open'
export { look, type LeadAsk, type LeadFacts, type LeadLook } from './look'
export { staffed, type Engines, type Staffed } from './staffed'
export { takesWork } from './takes'
export { whoGoesOn, whoHad } from './go-on'
