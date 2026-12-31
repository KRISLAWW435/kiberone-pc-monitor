// Client-side PowerShell script generators (UTF-8 BOM for Russian Windows)
// Works 100% statically on GitHub Pages without any backend server.
export {
  buildDiagnosticPs1,
  buildFolderAgentPs1,
  downloadTextFile,
} from './ps/diagnosticAndAgent';
export {
  buildLauncherConfigPayload,
  buildLauncherResetPs1,
  computePinHashHex,
} from './ps/launcherConfigAndReset';
export { buildLauncherPs1 } from './ps/launcherApp';
export { buildSchoolCertManagerCmd } from './ps/schoolCert';
