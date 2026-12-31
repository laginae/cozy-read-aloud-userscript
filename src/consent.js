// A browser-restored checkbox or a synthetic change is not a user grant.
export function bindConsent(input, changed) {
  let granted = false;
  const reset = () => { granted = input.checked = false; };
  reset();
  // A scripted checkbox click can otherwise cause a browser-generated change.
  input.addEventListener('click', event => {
    if(!event.isTrusted)event.preventDefault();
  });
  input.addEventListener('change', event => {
    granted = event.isTrusted === true && input.checked === true;
    input.checked = granted;
    changed(granted);
  });
  return { reset, allowed: () => granted && input.checked };
}
