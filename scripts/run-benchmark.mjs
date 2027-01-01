import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  runDailyTaskSimulationBenchmark,
  formatBenchmarkReportMarkdown,
} = require('../dist-electron/dailyTaskBenchmark.js');

const report = await runDailyTaskSimulationBenchmark();
console.log(formatBenchmarkReportMarkdown(report));

if (report.passedScenarios !== report.totalScenarios) {
  process.exitCode = 1;
}
