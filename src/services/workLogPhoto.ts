import { digestStringAsync, CryptoDigestAlgorithm, randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type LocalPhoto = { id: string; projectId: string };
export type UploadTicket = { method: string; uploadUrl: string; publicUrl: string };
const mime = "image/jpeg";

export function photoDirectory(hash: string) {
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw new Error("Invalid photo owner.");
  return new Directory(Paths.document, "work-" + hash);
}

async function localFile(owner: string, id: string, create = false) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid photo identifier.");
  const directory = photoDirectory(await digestStringAsync(CryptoDigestAlgorithm.SHA256, owner));
  if (create && !directory.exists) directory.create();
  return new File(directory, id + ".jpg");
}

export function discardCapture(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch { /* Temporary camera files may already have been evicted. */ }
}

export async function stagePhoto(owner: string, projectId: string, uri: string) {
  const id = randomUUID();
  const destination = await localFile(owner, id, true);
  try {
    const source = new File(uri);
    if (!source.exists || !source.size || source.size > 15 * 1024 * 1024) throw new Error();
    source.copy(destination);
    if (destination.size !== source.size) throw new Error();
    return { id, projectId };
  } catch {
    discardCapture(destination.uri);
    throw new Error("Cannot save this photo. Retake a smaller photo or remove it.");
  }
}

export async function removePhoto(owner: string, photo: LocalPhoto) {
  try {
    discardCapture((await localFile(owner, photo.id)).uri);
  } catch { /* Never interrupt a durable queue mutation for file cleanup. */ }
}

export async function uploadPhoto(owner: string, photo: LocalPhoto,
  presign: (body: string) => Promise<UploadTicket>, isCurrent: () => boolean) {
  const file = await localFile(owner, photo.id);
  if (!file.exists || !file.size) throw new Error("Photo missing. Remove it to submit this log.");
  if (!isCurrent()) throw new Error("Session changed.");
  const ticket = await presign(JSON.stringify({
    projectId: photo.projectId, fileName: "work.jpg", contentType: mime, sizeBytes: file.size,
  }));
  if (!isCurrent() || ticket.method !== "PUT" || ![ticket.publicUrl, ticket.uploadUrl].every(
    url => typeof url === "string" && /^https:\/\//i.test(url),
  )) throw new Error("Secure photo upload unavailable.");
  try {
    const response = await file.upload(ticket.uploadUrl, {
      httpMethod: "PUT", sessionType: "foreground", headers: { "Content-Type": mime },
    });
    if (response.status < 200 || response.status >= 300) throw new Error();
  } catch {
    // Native errors can include the signed URL. Keep it out of the queue.
    throw new Error("Photo upload failed.");
  }
  return ticket.publicUrl;
}
