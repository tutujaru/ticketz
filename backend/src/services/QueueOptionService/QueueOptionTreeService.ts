import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Queue from "../../models/Queue";
import QueueOption from "../../models/QueueOption";

export const normalizeQueueSelection = (value: unknown): string =>
  String(value ?? "")
    .trim()
    .replace(/^\[\s*|\s*\]$/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();

export const isExternalConversationClosureMessage = (value: unknown): boolean => {
  const message = normalizeQueueSelection(value);
  if (!message || /\bnao\b.*\b(finalizad|encerrad|concluid)/.test(message)) {
    return false;
  }
  return (
    /\b(seu\s+)?(chamado|atendimento|solicitacao|ticket)\b.*\b(finalizad|encerrad|concluid)/.test(
      message
    ) ||
    /\b(chamado|atendimento|solicitacao|ticket)\b.*\b(foi|esta)\b.*\b(finalizad|encerrad|concluid)/.test(
      message
    )
  );
};

export const findQueueOption = (
  options: QueueOption[] = [],
  selection: unknown
): QueueOption => {
  const normalized = normalizeQueueSelection(selection);
  return options.find(option =>
    [option.option, option.title, option.id].some(
      value => normalizeQueueSelection(value) === normalized
    )
  );
};

export const sortQueueOptions = (options: QueueOption[] = []) =>
  [...options].sort((left, right) => {
    const leftNumber = Number(left.option);
    const rightNumber = Number(right.option);
    if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
      return leftNumber - rightNumber;
    }
    return normalizeQueueSelection(left.option).localeCompare(
      normalizeQueueSelection(right.option),
      "pt-BR"
    );
  });

export const findQueueOptionChildren = async (
  queueId: number,
  parentId: number | null
): Promise<QueueOption[]> => {
  const options = await QueueOption.findAll({
    where: { queueId, parentId },
    order: [["option", "ASC"]]
  });
  return sortQueueOptions(options);
};

type QueueOptionInput = {
  queueId?: number;
  title?: string;
  option?: string;
  message?: string;
  parentId?: number | null;
  forwardQueueId?: number | null;
  exitChatbot?: boolean;
};

const sameValue = (left: unknown, right: unknown) =>
  normalizeQueueSelection(left) === normalizeQueueSelection(right);

export const validateQueueOptionInput = async (
  input: QueueOptionInput,
  current?: QueueOption
): Promise<void> => {
  const queueId = Number(input.queueId ?? current?.queueId);
  const parentId = input.parentId === undefined ? current?.parentId : input.parentId;
  const forwardQueueId =
    input.forwardQueueId === undefined
      ? current?.forwardQueueId
      : input.forwardQueueId;
  const exitChatbot =
    input.exitChatbot === undefined ? current?.exitChatbot : input.exitChatbot;
  const title = input.title === undefined ? current?.title : input.title;
  const option = input.option === undefined ? current?.option : input.option;

  if (!Number.isInteger(queueId) || queueId <= 0) {
    throw new AppError("ERR_QUEUE_OPTION_QUEUE_REQUIRED");
  }
  if (!String(title || "").trim()) {
    throw new AppError("ERR_QUEUE_OPTION_TITLE_REQUIRED");
  }
  if (!String(option || "").trim()) {
    throw new AppError("ERR_QUEUE_OPTION_NUMBER_REQUIRED");
  }

  const queue = await Queue.findByPk(queueId);
  if (!queue) throw new AppError("ERR_QUEUE_NOT_FOUND", 404);

  let parent: QueueOption = null;
  if (parentId !== null && parentId !== undefined) {
    if (Number(parentId) === Number(current?.id)) {
      throw new AppError("ERR_QUEUE_OPTION_CANNOT_BE_OWN_PARENT");
    }
    parent = await QueueOption.findByPk(parentId);
    if (!parent || Number(parent.queueId) !== queueId) {
      throw new AppError("ERR_QUEUE_OPTION_PARENT_INVALID");
    }

    const visited = new Set<number>();
    let ancestor: QueueOption = parent;
    while (ancestor) {
      if (visited.has(ancestor.id)) {
        throw new AppError("ERR_QUEUE_OPTION_CYCLE");
      }
      visited.add(ancestor.id);
      if (Number(ancestor.id) === Number(current?.id)) {
        throw new AppError("ERR_QUEUE_OPTION_CYCLE");
      }
      ancestor = ancestor.parentId
        ? await QueueOption.findByPk(ancestor.parentId)
        : null;
    }
  }

  if (forwardQueueId !== null && forwardQueueId !== undefined) {
    const forwardQueue = await Queue.findByPk(forwardQueueId);
    if (!forwardQueue || Number(forwardQueue.companyId) !== Number(queue.companyId)) {
      throw new AppError("ERR_QUEUE_OPTION_FORWARD_QUEUE_INVALID");
    }
  }

  if (exitChatbot && forwardQueueId) {
    throw new AppError("ERR_QUEUE_OPTION_CONFLICTING_ACTIONS");
  }

  const siblings = await QueueOption.findAll({
    where: {
      queueId,
      parentId: parentId ?? { [Op.is]: null }
    }
  });
  const duplicate = siblings.find(
    sibling =>
      Number(sibling.id) !== Number(current?.id) &&
      (sameValue(sibling.option, option) || sameValue(sibling.title, title))
  );
  if (duplicate) {
    throw new AppError("ERR_QUEUE_OPTION_DUPLICATE");
  }
};
