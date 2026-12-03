import { parseAndNormalizeLocalPlayerMetadata } from "~/utils/playerMetadataDefaults";

export function sanitizeLocalStorage() {
  // FYI: no need to sanitize the userID field because it's normal
  // for signed in users to not have this field set.

  const username = localStorage.getItem("squeak-username");
  const metadata = localStorage.getItem("squeak-playerMetadata");

  if (username) {
    try {
      const parsedUsername = JSON.parse(username);

      if (typeof parsedUsername !== "string") {
        throw new Error("Invalid username format");
      }
    } catch (e) {
      localStorage.setItem("squeak-username", "");
    }
  } else {
    localStorage.setItem("squeak-username", "");
  }

  const normalizedMetadata = parseAndNormalizeLocalPlayerMetadata(metadata);
  localStorage.setItem(
    "squeak-playerMetadata",
    JSON.stringify(normalizedMetadata),
  );
}
