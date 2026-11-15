// Runs once when the website's server starts (the Next.js instrumentation hook).
// It starts the escalation timer: on the real date, sick-report reminders and automatic offers fire by themselves.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startEscalationTimer } = await import('./lib/ticker');
    startEscalationTimer();
  }
}
