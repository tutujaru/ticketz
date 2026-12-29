import crypto from "crypto";
import AppError from "../errors/AppError";
import Whatsapp from "../models/Whatsapp";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import Message from "../models/Message";
import Queue from "../models/Queue";
import QueueOption from "../models/QueueOption";
import {
  detectTributaryMode,
  formatTributaryResult,
  getTributaryHumanQueue,
  lookupTributary,
  tributaryPrompt
} from "./TributaryServices/TributaryLookupService";
import CreateOrUpdateContactService from "./ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "./TicketServices/FindOrCreateTicketService";
import CreateMessageService from "./MessageServices/CreateMessageService";
import { getIO } from "../libs/socket";
import formatBody from "../helpers/Mustache";
import {
  findQueueOption as findQueueOptionFromTree,
  isExternalConversationClosureMessage,
  normalizeQueueSelection as normalizeQueueSelectionFromTree,
  sortQueueOptions
} from "./QueueOptionService/QueueOptionTreeService";
import UpdateTicketService from "./TicketServices/UpdateTicketService";

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v26.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

export const isWhatsappCloudApi = (whatsapp: Whatsapp): boolean =>
  whatsapp.provider === "whatsapp-cloud-api";

const getConfig = (whatsapp: Whatsapp) => {
  if (!whatsapp.tokenMeta || !whatsapp.metaPhoneNumberId) {
    throw new AppError("ERR_WHATSAPP_CLOUD_API_NOT_CONFIGURED", 400);
  }
  return {
    accessToken: whatsapp.tokenMeta,
    phoneNumberId: whatsapp.metaPhoneNumberId
  };
};

const graphRequest = async (
  whatsapp: Whatsapp,
  body: Record<string, unknown>
) => {
  const { accessToken, phoneNumberId } = getConfig(whatsapp);
  const response = await fetch(`${GRAPH_URL}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body })
  });
  const data = await response.json();
  if (!response.ok) {
    throw new AppError(data?.error?.message || "ERR_WHATSAPP_CLOUD_API");
  }
  return data;
};

export const sendCloudTextMessage = async (
  whatsapp: Whatsapp,
  number: string,
  body: string
) =>
  graphRequest(whatsapp, {
    recipient_type: "individual",
    to: number.replace(/\D/g, ""),
    type: "text",
    text: { preview_url: true, body }
  });

export const sendCloudProtocolCodeMessage = async (
  whatsapp: Whatsapp,
  number: string,
  code: string
) => {
  const templateName = process.env.META_PROTOCOL_TEMPLATE_NAME;
  const templateLanguage =
    process.env.META_PROTOCOL_TEMPLATE_LANGUAGE || "pt_BR";

  if (!templateName) {
    return sendCloudTextMessage(
      whatsapp,
      number,
      `Código de confirmação para consultar seu protocolo: ${code}. Este código é válido por 10 minutos.`
    );
  }

  return graphRequest(whatsapp, {
    recipient_type: "individual",
    to: number.replace(/\D/g, ""),
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLanguage },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: code }]
        }
      ]
    }
  });
};

export const sendCloudMediaMessage = async (
  whatsapp: Whatsapp,
  number: string,
  filePath: string,
  mimetype: string,
  filename: string,
  caption?: string
) => {
  const { accessToken, phoneNumberId } = getConfig(whatsapp);
  const file = await (await import("fs/promises")).readFile(filePath);
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append(
    "file",
    new Blob([file as unknown as BlobPart], { type: mimetype }),
    filename
  );
  const upload = await fetch(`${GRAPH_URL}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form
  });
  const uploadData = await upload.json();
  if (!upload.ok || !uploadData.id) {
    throw new AppError(uploadData?.error?.message || "ERR_WHATSAPP_CLOUD_API");
  }
  const type = mimetype.startsWith("image/")
    ? "image"
    : mimetype.startsWith("video/")
      ? "video"
      : mimetype.startsWith("audio/")
        ? "audio"
        : "document";
  return graphRequest(whatsapp, {
    recipient_type: "individual",
    to: number.replace(/\D/g, ""),
    type,
    [type]: { id: uploadData.id, ...(caption ? { caption } : {}) }
  });
};

export const verifyCloudWebhookSignature = (
  rawBody: Buffer,
  signature: string | undefined,
  appSecret: string
): boolean => {
  if (!signature || !signature.startsWith("sha256=") || !appSecret)
    return false;
  const expected = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody.toString("utf8"))
    .digest("hex");
  return signature.slice(7).toLowerCase() === expected;
};

const getText = (message: any): string => {
  if (message.type === "text") return message.text?.body || "";
  if (message.type === "button") return message.button?.text || "";
  if (message.type === "interactive") {
    return (
      message.interactive?.button_reply?.id ||
      message.interactive?.list_reply?.id ||
      message.interactive?.button_reply?.title ||
      message.interactive?.list_reply?.title ||
      ""
    );
  }
  return message[message.type]?.caption || `[${message.type}]`;
};

const normalizeMenuSelection = (value: unknown): string =>
  normalizeQueueSelectionFromTree(value);

const findQueueOption = (
  options: QueueOption[] = [],
  selection: unknown
): QueueOption => {
  return findQueueOptionFromTree(options, selection);
};

const findQueue = (queues: Queue[], selection: unknown): Queue => {
  const normalizedSelection = normalizeMenuSelection(selection);

  return queues.find((queue, index) =>
    [index + 1, queue.id, queue.name].some(
      value => normalizeMenuSelection(value) === normalizedSelection
    )
  );
};

const sendCloudBotText = async (
  whatsapp: Whatsapp,
  ticket: Ticket,
  body: string
) => {
  if (!body?.trim()) return;

  const formattedBody = formatBody(body, ticket);
  const response = await sendCloudTextMessage(
    whatsapp,
    ticket.contact.number,
    formattedBody
  );
  const messageId = response?.messages?.[0]?.id;
  if (!messageId) throw new AppError("ERR_WHATSAPP_CLOUD_API");

  await CreateMessageService({
    messageData: {
      id: messageId,
      ticketId: ticket.id,
      contactId: ticket.contactId,
      body: formattedBody,
      fromMe: true,
      read: true,
      ack: 1,
      remoteJid: `${ticket.contact.number}@s.whatsapp.net`,
      dataJson: JSON.stringify(response)
    },
    companyId: ticket.companyId
  });
};

const queueMenu = (queues: Queue[]) =>
  queues.map((queue, index) => `*[ ${index + 1} ]* - ${queue.name}`).join("\n");

const queueOptionMenu = (options: QueueOption[]) =>
  options.map(option => `*[ ${option.option} ]* - ${option.title}`).join("\n");

const startCloudQueue = async (
  whatsapp: Whatsapp,
  ticket: Ticket,
  queue: Queue
) => {
  const options = sortQueueOptions(queue.options || []);
  await ticket.update({
    queueId: queue.id,
    chatbot: options.length > 0,
    status: "pending"
  });
  ticket.queue = queue;

  const menu = [queue.greetingMessage?.trim(), queueOptionMenu(options)]
    .filter(Boolean)
    .join("\n\n");
  await sendCloudBotText(whatsapp, ticket, menu);
};

const handleCloudChatbot = async (
  whatsapp: Whatsapp,
  ticket: Ticket,
  messageBody: string,
  justCreated: boolean
) => {
  const queues = whatsapp.queues || [];
  if (isExternalConversationClosureMessage(messageBody) && ticket.chatbot) {
    await UpdateTicketService({
      ticketData: {
        chatbot: false,
        queueOptionId: null,
        status: "closed",
        justClose: true
      },
      ticketId: ticket.id,
      companyId: ticket.companyId,
      dontRunChatbot: true
    });
    return;
  }
  if (!justCreated && !ticket.chatbot) return;
  const command = normalizeMenuSelection(messageBody);

  if (command === "menu") {
    await ticket.update({ queueOptionId: null, chatbot: true });
    const queue = queues.find(item => item.id === ticket.queueId);
    if (queue) await startCloudQueue(whatsapp, ticket, queue);
    return;
  }

  if (["sair", "cancelar", "atendente"].includes(command)) {
    await UpdateTicketService({
      ticketData: {
        chatbot: false,
        queueOptionId: null,
        status: "closed",
        justClose: true
      },
      ticketId: ticket.id,
      companyId: ticket.companyId,
      dontRunChatbot: true
    });
    await sendCloudBotText(
      whatsapp,
      ticket,
      "Seu atendimento foi encerrado. Quando precisar, envie uma nova mensagem."
    );
    return;
  }

  if (justCreated && ticket.queueId) {
    const initialQueue = queues.find(item => item.id === ticket.queueId);
    if (initialQueue) {
      await startCloudQueue(whatsapp, ticket, initialQueue);
      return;
    }
  }

  if (!ticket.queueId) {
    const selectedQueue = findQueue(queues, messageBody);
    if (selectedQueue) {
      await startCloudQueue(whatsapp, ticket, selectedQueue);
      return;
    }

    if (queues.length > 1) {
      await ticket.update({ chatbot: true });
      const body = whatsapp.greetingMessage || "Olá! Escolha uma opção:";
      await sendCloudBotText(
        whatsapp,
        ticket,
        `${body}\n\n${queueMenu(queues)}`
      );
    } else if (queues.length === 1) {
      await startCloudQueue(whatsapp, ticket, queues[0]);
    } else if (justCreated && whatsapp.greetingMessage?.trim()) {
      await sendCloudBotText(whatsapp, ticket, whatsapp.greetingMessage);
    }
    return;
  }

  const queue = queues.find(item => item.id === ticket.queueId);
  if (!queue || !ticket.chatbot) return;

  const currentOption = ticket.queueOptionId
    ? await QueueOption.findByPk(ticket.queueOptionId)
    : null;

  if (ticket.queueOptionId && ["#", "voltar"].includes(command)) {
    const parentId = currentOption?.parentId || null;
    await ticket.update({ queueOptionId: parentId });

    if (parentId) {
      const parentOption = await QueueOption.findByPk(parentId);
      const childOptions = await QueueOption.findAll({
        where: { parentId },
        order: [["option", "ASC"]]
      });
      const body = parentOption?.message || "Escolha uma opção:";
      await sendCloudBotText(
        whatsapp,
        ticket,
        [body, queueOptionMenu(childOptions)].filter(Boolean).join("\n\n")
      );
    } else {
      await sendCloudBotText(
        whatsapp,
        ticket,
        [queue.greetingMessage, queueOptionMenu(queue.options || [])]
          .filter(Boolean)
          .join("\n\n")
      );
    }
    return;
  }

  if (ticket.queueOptionId) {
    const tributaryMode = detectTributaryMode(
      currentOption?.title,
      currentOption?.message
    );
    if (tributaryMode) {
      if (String(messageBody || "").trim() === "3") {
        const humanQueue = await getTributaryHumanQueue(
          ticket.companyId,
          tributaryMode
        );
        if (humanQueue) {
          await ticket.update({
            chatbot: false,
            queueOptionId: null,
            queueId: humanQueue.id,
            status: "pending"
          });
          ticket.queue = humanQueue;
          await sendCloudBotText(
            whatsapp,
            ticket,
            humanQueue.greetingMessage || "Você será atendido em breve."
          );
          return;
        }
      }
      const document = String(messageBody || "").replace(/\D/g, "");
      let response = tributaryPrompt(tributaryMode);
      if (document.length === 11 || document.length === 14) {
        try {
          response = formatTributaryResult(
            await lookupTributary(tributaryMode, document, ticket.companyId),
            !!(await getTributaryHumanQueue(ticket.companyId, tributaryMode))
          );
        } catch (error: any) {
          response = error?.message || "Não foi possível realizar a consulta.";
        }
      }
      await sendCloudBotText(whatsapp, ticket, response);
      return;
    }
  }

  const availableOptions = sortQueueOptions(
    ticket.queueOptionId
      ? await QueueOption.findAll({
          where: { parentId: ticket.queueOptionId },
          order: [["option", "ASC"]]
        })
      : queue.options || []
  );
  const option = findQueueOption(availableOptions, messageBody);
  if (!option) {
    const body =
      currentOption?.message ||
      queue.greetingMessage ||
      "Escolha uma opção válida:";
    await sendCloudBotText(
      whatsapp,
      ticket,
      [body, queueOptionMenu(availableOptions)].filter(Boolean).join("\n\n")
    );
    return;
  }

  await ticket.update({ queueOptionId: option.id });
  if (option.exitChatbot || option.forwardQueueId) {
    await ticket.update({
      chatbot: false,
      queueOptionId: option.exitChatbot ? null : option.id,
      queueId: option.forwardQueueId || ticket.queueId
    });
    if (option.message?.trim()) {
      await sendCloudBotText(whatsapp, ticket, option.message);
    }
    return;
  }

  const childOptions = await QueueOption.findAll({
    where: { parentId: option.id },
    order: [["option", "ASC"]]
  });

  if (childOptions.length > 0) {
    await sendCloudBotText(
      whatsapp,
      ticket,
      [option.message?.trim(), queueOptionMenu(childOptions)]
        .filter(Boolean)
        .join("\n\n")
    );
  } else if (option.message?.trim()) {
    await sendCloudBotText(whatsapp, ticket, option.message);
  }
};

export const processCloudWebhook = async (payload: any): Promise<void> => {
  if (payload?.object !== "whatsapp_business_account") return;
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (change.field !== "messages" || !value?.messages) continue;
      const whatsapp = await Whatsapp.findOne({
        where: { metaPhoneNumberId: value.metadata?.phone_number_id },
        include: [
          {
            model: Queue,
            as: "queues",
            include: [
              {
                model: QueueOption,
                as: "options",
                where: { parentId: null },
                required: false
              }
            ]
          }
        ]
      });
      if (!whatsapp) continue;
      for (const incoming of value.messages) {
        if (!incoming.id || (await Message.findByPk(incoming.id))) continue;
        const sender = incoming.from;
        const profile = value.contacts?.find(
          (contact: any) => contact.wa_id === sender
        );
        const contact = await CreateOrUpdateContactService({
          name: profile?.profile?.name || sender,
          number: sender,
          companyId: whatsapp.companyId,
          channel: "whatsapp"
        });
        const { ticket, justCreated } = await FindOrCreateTicketService(
          contact,
          whatsapp.id,
          whatsapp.companyId,
          {
            incrementUnread: true,
            queue:
              whatsapp.queues?.length === 1 ? whatsapp.queues[0] : undefined
          }
        );
        const message = await CreateMessageService({
          messageData: {
            id: incoming.id,
            ticketId: ticket.id,
            contactId: contact.id,
            body: getText(incoming),
            fromMe: false,
            read: false,
            ack: 1,
            remoteJid: `${sender}@s.whatsapp.net`,
            dataJson: JSON.stringify(incoming)
          },
          companyId: whatsapp.companyId
        });
        await ticket.update({
          lastMessage: message.body.substring(0, 255).replace(/\n/g, " ")
        });
        await handleCloudChatbot(
          whatsapp,
          ticket,
          message.body.trim(),
          justCreated
        );
      }
    }
  }
};

export const updateCloudMessageStatus = async (
  whatsapp: Whatsapp,
  status: any
): Promise<void> => {
  const message = await Message.findOne({
    where: { id: status.id },
    include: [{ model: Ticket, where: { whatsappId: whatsapp.id } }]
  });
  if (!message) return;
  const ack =
    { sent: 2, delivered: 3, read: 4, failed: -1 }[status.status] || 1;
  await message.update({ ack });
  getIO()
    .to(message.ticketId.toString())
    .emit(`company-${message.companyId}-appMessage`, {
      action: "update",
      message
    });
};
