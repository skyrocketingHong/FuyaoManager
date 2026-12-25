export type CiBuildSelection = { jobId: number; commit: string };

export type CiBuild = CiBuildSelection & {
  ref: string;
  version?: string;
  createdAt?: string;
  pipelineId?: number;
};

export function matchesCiBuild(result: CiBuildSelection, selected?: CiBuildSelection) {
  return !selected || result.jobId === selected.jobId && result.commit === selected.commit;
}

export function validateCiBuilds(builds: CiBuild[] | undefined) {
  if (!Array.isArray(builds) || builds.some((build) => !build || !Number.isSafeInteger(build.jobId) || build.jobId <= 0 ||
    !/^[a-f0-9]{40}$/.test(build.commit) || typeof build.ref !== "string" || !build.ref ||
    build.version !== undefined && typeof build.version !== "string" ||
    build.createdAt !== undefined && typeof build.createdAt !== "string") ||
    new Set(builds.map(({ jobId }) => jobId)).size !== builds.length)
    throw new Error("CI 构建清单响应无效");
  return builds;
}
