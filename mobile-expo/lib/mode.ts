// Demo mode: the app runs on sample data kept in memory, with no account.
// It is turned on by "Ver demonstração" on the login screen, by ?demo=1 in the
// web address, or by the preview page setting globalThis.__COPILOTO_DEMO__.

const fromEnvironment = () => {
  const g = globalThis as { __COPILOTO_DEMO__?: boolean; location?: { search?: string } };
  return !!g.__COPILOTO_DEMO__ || /[?&]demo=1/.test(g.location?.search ?? '');
};

let demo = fromEnvironment();

export const isDemo = () => demo;
export const setDemo = (value: boolean) => { demo = value; };
