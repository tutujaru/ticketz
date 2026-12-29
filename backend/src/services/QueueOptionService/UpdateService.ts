import QueueOption from "../../models/QueueOption";
import ShowService from "./ShowService";
import { validateQueueOptionInput } from "./QueueOptionTreeService";

interface QueueData {
  queueId?: number;
  title?: string;
  option?: string;
  message?: string;
  parentId?: number;
}

const UpdateService = async (
  queueOptionId: number | string,
  queueOptionData: QueueData
): Promise<QueueOption> => {
  const queueOption = await ShowService(queueOptionId);

  await validateQueueOptionInput(queueOptionData, queueOption);
  await queueOption.update(queueOptionData);

  return queueOption;
};

export default UpdateService;
