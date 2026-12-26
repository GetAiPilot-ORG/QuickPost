/**
 * Normalizes platform API/worker error strings into clear, actionable messages for users.
 *
 * @param {string|null|undefined} rawError
 * @param {string|null|undefined} [platform]
 * @returns {string}
 */
export function formatUserFriendlyError(rawError, platform = null) {
  if (!rawError) return "";
  const errStr = String(rawError);
  const isYoutube =
    platform === "youtube" ||
    String(platform).startsWith("youtube") ||
    /youtube/i.test(errStr);

  if (/unauthorized|401/i.test(errStr) && isYoutube) {
    return "No YouTube channel found for this Google account. Please create a channel at youtube.com/create_channel and reconnect your YouTube account.";
  }
  if (/channelnotfound|youtubesignuprequired|no youtube channel/i.test(errStr)) {
    return "No YouTube channel exists for this Google account. Please visit youtube.com/create_channel to create your channel and reconnect.";
  }
  if ((/status code 404/i.test(errStr) || /404/i.test(errStr)) && isYoutube) {
    return "No YouTube channel found for this Google account. Please visit youtube.com/create_channel to create your channel and reconnect.";
  }
  if (/invalid video description/i.test(errStr)) {
    return "YouTube rejected the video description because it contains unsupported characters (such as < or >) or exceeds 5,000 characters. Please remove < or > and try again.";
  }
  if (/invalid video title/i.test(errStr)) {
    return "YouTube rejected the video title because it contains unsupported characters (such as < or >) or exceeds 100 characters. Please remove < or > and try again.";
  }
  if (/status code 404|media download/i.test(errStr)) {
    return "The uploaded media file expired or was missing in temporary storage before processing. Please create a new post to broadcast.";
  }
  if (/invalid_grant|token expired|reauth_required/i.test(errStr)) {
    return "Account authorization expired. Please reconnect this account in Settings / Channels.";
  }
  if (/quota|rate limit|429|quotaexceeded/i.test(errStr)) {
    return "Publishing limit reached for this platform. Please wait a few moments before trying again.";
  }

  let cleaned = errStr.replace(/^\[Attempt\s+\d+\]\s*/i, "");
  cleaned = cleaned.replace(/^REAUTH_REQUIRED:\s*/i, "");
  cleaned = cleaned.replace(/^Platform publishing failed\s*-\s*/i, "");
  cleaned = cleaned.replace(
    /(?:^|\s*\|\s*)([a-zA-Z0-9_-]+):[0-9a-fA-F-]{8,}(?::\s*|\s*-\s*)/gi,
    (_m, p) => `${p.charAt(0).toUpperCase() + p.slice(1)}: `
  );
  cleaned = cleaned.replace(
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g,
    ""
  );
  cleaned = cleaned.replace(/Instagram:\s*Instagram publishing failed:\s*/gi, "Instagram: ");
  if (/^youtube:\s*/i.test(cleaned)) {
    const sub = cleaned.replace(/^youtube:\s*/i, "");
    if (/unauthorized|401|404|channel/i.test(sub)) {
      return "No YouTube channel found for this Google account. Please create a channel at youtube.com/create_channel and reconnect.";
    }
  }
  return cleaned.trim();
}
