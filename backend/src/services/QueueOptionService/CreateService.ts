import QueueOption from "../../models/QueueOption";
import { validateQueueOptionInput } from "./QueueOptionTreeService";

interface QueueOptionData {
  queueId: number;
  title: string;
  option: string;
  message?: string;
  parentId?: number;
}

const CreateService = async (
  queueOptionData: QueueOptionData
): Promise<QueueOption> => {
  await validateQueueOptionInput(queueOptionData);
  const queueOption = await QueueOption.create(queueOptionData);
  return queueOption;
};

export default CreateService;
