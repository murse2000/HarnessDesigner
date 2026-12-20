import { backendInvoke, isTauri } from "../platform";

export type ProjectFileMetadata = {
  modifiedMs: number;
  size: number;
};

export async function getProjectFileMetadata(path: string): Promise<ProjectFileMetadata | null> {
  if (!isTauri()) return null;
  try {
    return await backendInvoke<ProjectFileMetadata | null>("get_project_file_metadata", { path });
  } catch {
    return null;
  }
}

export function hasExternalFileChange(known: ProjectFileMetadata | null, current: ProjectFileMetadata | null): boolean {
  if (!known || !current) return false;
  return known.modifiedMs !== current.modifiedMs || known.size !== current.size;
}
