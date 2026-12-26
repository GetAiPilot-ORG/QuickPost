function providerOf(channel) {
  const provider = String(channel).split(':')[0].trim().toLowerCase();
  return provider === 'google-business' ? 'googlebusiness' : provider;
}

export function summarizePlatforms(accounts, broadcasts, inRange) {
  const rows = new Map();
  function rowFor(provider) {
    if (!rows.has(provider)) {
      rows.set(provider, { provider, accounts: 0, sent: 0, failed: 0, queued: 0 });
    }
    return rows.get(provider);
  }
  for (const account of accounts) {
    if (account.connected !== false) rowFor(providerOf(account.provider)).accounts++;
  }

  for (const post of broadcasts) {
    const pending = ['scheduled', 'queued', 'processing'].includes(post.status);
    if (!pending && !inRange.has(post)) continue;
    if (!pending && !['sent', 'partially_sent', 'failed'].includes(post.status)) continue;

    const data = post.platform_data || {};
    const targets = new Set();
    const successes = new Set();
    const failures = new Set();
    for (const list of [post.selected_channels, data.selectedChannels]) {
      if (Array.isArray(list)) list.forEach(channel => targets.add(providerOf(channel)));
    }
    if (Array.isArray(data.completedChannels)) {
      data.completedChannels.forEach(channel => successes.add(providerOf(channel)));
    }
    for (const [key, value] of Object.entries(post)) {
      if (key.endsWith('_success') && value === true) successes.add(providerOf(key.slice(0, -8)));
    }
    for (const results of [data.results, data.channelResults]) {
      for (const [channel, result] of Object.entries(results || {})) {
        if (result?.success === true) successes.add(providerOf(channel));
        if (result?.success === false) failures.add(providerOf(channel));
      }
    }
    for (const provider of new Set([...targets, ...successes, ...failures])) {
      if (!provider) continue;
      const row = rowFor(provider);
      if (pending) {
        if (targets.has(provider) && !successes.has(provider)) row.queued++;
      } else if (successes.has(provider) || (post.status === 'sent' && !failures.has(provider))) {
        row.sent++;
      } else if (post.status === 'failed' || failures.has(provider) ||
                 (post.status === 'partially_sent' && post[provider + '_success'] === false)) {
        row.failed++;
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.sent - a.sent || a.provider.localeCompare(b.provider));
}
