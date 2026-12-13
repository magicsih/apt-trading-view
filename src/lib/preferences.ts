type Option = 'analytics' | 'ads' | 'comments';
const key = (option: Option) => 'apt.' + option + '.v1';
export function choice(option: Option) {
  try {
    const value = localStorage.getItem(key(option));
    return value === 'allow' || value === 'deny' ? value : null;
  } catch {
    return null;
  }
}
export function save(option: Option, allowed: boolean) {
  try {
    localStorage.setItem(key(option), allowed ? 'allow' : 'deny');
    return true;
  } catch {
    return false;
  }
}
