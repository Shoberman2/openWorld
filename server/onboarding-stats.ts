// For GET /api/stats: how the Chairman's first-launch setup goes, from the local event log. Only first runs count
// (the setup taken again from the menu does not), and runs by a test browser are left out.

const STEPS = ['hello', 'models', 'project', 'alerts', 'name'] as const;
type Step = (typeof STEPS)[number];

export interface OnboardingStats {
  /** Times the setup was begun at its first question. */
  begun: number;
  /** Times it was answered through to his name, and times it was passed up at the first question. */
  finished: number;
  passedUp: number;
  /** finished / begun. Pass mark: 0.6. */
  finishShare: number;
  /** Times each question was reached. Where the numbers fall is where people leave. */
  reached: Record<Step, number>;
  /** What was set up on the way. */
  modelChosen: number;
  noModel: number;
  projectsAdded: number;
  /** Setups that added at least one project, over setups begun. Pass mark: 0.5. */
  projectShare: number;
  alertsOn: number;
  /** Things that went wrong on the way: a look for folders that failed, a folder that could not be added, notifications refused. */
  lookFailed: number;
  addFailed: number;
  alertsRefused: number;
}

export function onboardingStats(lines: readonly string[]): OnboardingStats {
  const out: OnboardingStats = {
    begun: 0, finished: 0, passedUp: 0, finishShare: 0, reached: { hello: 0, models: 0, project: 0, alerts: 0, name: 0 },
    modelChosen: 0, noModel: 0, projectsAdded: 0, projectShare: 0, alertsOn: 0, lookFailed: 0, addFailed: 0, alertsRefused: 0,
  };
  /** The setup now under way passed the name question up, or added a project. */
  let passed = false, withProject = 0, addedInThis = false;
  for (const line of lines) {
    let e: { name?: string; props?: Record<string, unknown> };
    try { e = JSON.parse(line); } catch { continue; }
    const p = e.props;
    if (e.name !== 'onboarding' || !p || p.automated || p.first !== true) continue;
    const step = p.step as Step, did = String(p.did ?? '');
    if (!STEPS.includes(step)) continue;
    if (did === 'shown') out.reached[step] += 1;
    if (step === 'hello' && did === 'shown') { out.begun += 1; passed = false; addedInThis = false; }
    else if (step === 'hello' && did === 'passed') { out.passedUp += 1; passed = true; }
    else if (step === 'models' && (did === 'picked' || did === 'one')) out.modelChosen += 1;
    else if (step === 'models' && did === 'later') out.noModel += 1;
    else if (step === 'project' && did === 'added') { out.projectsAdded += 1; if (!addedInThis) { addedInThis = true; withProject += 1; } }
    else if (step === 'project' && did === 'find_failed') out.lookFailed += 1;
    else if (step === 'project' && did === 'add_failed') out.addFailed += 1;
    else if (step === 'alerts' && did === 'on') out.alertsOn += 1;
    else if (step === 'alerts' && did === 'refused') out.alertsRefused += 1;
    else if (step === 'name' && (did === 'named' || did === 'kept') && !passed) out.finished += 1;
  }
  const share = (n: number) => (out.begun ? Math.round((n / out.begun) * 1000) / 1000 : 0);
  out.finishShare = share(out.finished);
  out.projectShare = share(withProject);
  return out;
}
