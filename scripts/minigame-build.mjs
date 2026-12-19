import { parseArgs } from 'node:util';

const switches = {
  trial: 'trial',
  preview: 'cohesion-preview',
  siege: 'protocol-siege',
  social: 'wechat-social',
};

function variant(name, ...enabled) {
  const flags = Object.fromEntries(Object.keys(switches).map(key => [key, enabled.includes(key)]));
  return Object.freeze({ name, ...flags });
}

// Only these combinations have a matching runtime, storage policy and open-data entry.
export const profiles = Object.freeze([
  variant('release'),
  variant('trial', 'trial'),
  variant('preview', 'preview'),
  variant('siege', 'preview', 'siege'),
  variant('social', 'preview', 'social'),
  variant('siege-social', 'preview', 'siege', 'social'),
]);

export function parseBuild(args) {
  const { values } = parseArgs({
    args,
    options: Object.fromEntries([...Object.values(switches), 'force-assets'].map(key => [key, { type: 'boolean' }])),
  });
  const profile = profiles.find(item => Object.entries(switches).every(([key, flag]) => item[key] === !!values[flag]));
  if (!profile) throw new Error('--wechat-social and --protocol-siege require --cohesion-preview, which excludes --trial');
  if (profile.name !== 'release' && values['force-assets']) throw new Error('Only the release build can refresh assets');
  return { ...profile, forceAssets: !!values['force-assets'] };
}

export function bundleOptions(profile) {
  return {
    entryPoints: {
      game: profile.preview ? 'src/minigame/preview.ts' : 'src/minigame/main.ts',
      ...(profile.social && { 'openDataContext/index': 'src/minigame/openDataFriends.ts' }),
    },
    bundle: true,
    format: 'iife',
    target: ['es2018'],
    platform: 'browser',
    minify: true,
    define: {
      __WX_TRIAL__: String(profile.trial),
      __WX_COHESION__: String(profile.preview),
      __WX_SOCIAL__: String(profile.social),
      __WX_SIEGE__: String(profile.siege),
      'process.env.NODE_ENV': '"production"',
    },
  };
}
