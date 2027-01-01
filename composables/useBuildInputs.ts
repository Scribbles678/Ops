/**
 * Counts saves of what a build reads (staffing targets, required assignments), so a preview
 * on Create Schedule knows it is out of date and builds itself again.
 */
export const useBuildInputs = () => {
  const version = useState('build-inputs-version', () => 0)
  return { version, changed: () => { version.value++ } }
}
