const key = 'oberon:portal:remembered-owner';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function canRememberOwner(administration: boolean) {
  return !administration && globalThis.location?.origin === 'https://app.oberon.com.ar';
}

export function readRememberedOwner(): string {
  try {
    const value = globalThis.localStorage.getItem(key);
    return value && uuid.test(value) ? value.toLowerCase() : '';
  } catch {
    return '';
  }
}

export function saveRememberedOwner(value: string): boolean {
  try {
    if (!value) globalThis.localStorage.removeItem(key);
    else if (uuid.test(value)) globalThis.localStorage.setItem(key, value.toLowerCase());
    else return false;
    return true;
  } catch {
    return false;
  }
}
