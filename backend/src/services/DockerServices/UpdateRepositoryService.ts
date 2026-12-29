import { execFile } from "child_process";
import { promisify } from "util";

import AppError from "../../errors/AppError";

const execFileAsync = promisify(execFile);
const UPDATE_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_BUFFER = 1024 * 1024;
let updateInProgress = false;

type CommandError = {
  code?: string | number;
  killed?: boolean;
  message?: string;
  stdout?: string;
  stderr?: string;
};

const scriptPath = () =>
  process.env.TICKETZ_UPDATE_SCRIPT || "/usr/local/bin/ticketz-update";

const formatOutput = (stdout = "", stderr = "") =>
  [stdout, stderr].filter(Boolean).join("\n").trim().slice(-20000);

const UpdateRepositoryService = async () => {
  if (updateInProgress) {
    throw new AppError("Já existe uma atualização em andamento.", 409);
  }

  updateInProgress = true;
  try {
    const script = scriptPath();
    const result = await execFileAsync(script, [], {
      timeout: UPDATE_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      windowsHide: true
    });

    return {
      updated: true,
      script,
      output: formatOutput(result.stdout, result.stderr)
    };
  } catch (error) {
    const commandError = error as CommandError;
    const message = commandError.message || "Falha ao atualizar o repositório.";

    if (commandError.code === "ENOENT") {
      throw new AppError(
        `Script de atualização não configurado: ${scriptPath()}`,
        503
      );
    }

    if (commandError.killed) {
      throw new AppError(
        "A atualização excedeu o tempo limite de 15 minutos.",
        504
      );
    }

    throw new AppError(
      `${message}${
        formatOutput(commandError.stdout, commandError.stderr)
          ? `\n${formatOutput(commandError.stdout, commandError.stderr)}`
          : ""
      }`,
      500
    );
  } finally {
    updateInProgress = false;
  }
};

export default UpdateRepositoryService;
