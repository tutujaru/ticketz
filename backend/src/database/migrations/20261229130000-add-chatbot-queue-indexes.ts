import { QueryInterface } from "sequelize";

export default {
  async up(queryInterface: QueryInterface) {
    await queryInterface.addIndex("QueueOptions", {
      fields: ["queueId", "parentId"],
      name: "idx_queue_options_queue_parent"
    });
    await queryInterface.addIndex("QueueOptions", {
      fields: ["parentId", "option"],
      name: "idx_queue_options_parent_option"
    });
    await queryInterface.addIndex("Tickets", {
      fields: ["queueId", "chatbot"],
      name: "idx_tickets_queue_chatbot"
    });
    await queryInterface.addIndex("Tickets", {
      fields: ["queueOptionId"],
      name: "idx_tickets_queue_option"
    });
    await queryInterface.addIndex("Tickets", {
      fields: ["whatsappId", "status", "updatedAt"],
      name: "idx_tickets_whatsapp_status_updated"
    });
  },

  async down(queryInterface: QueryInterface) {
    for (const name of [
      "idx_tickets_whatsapp_status_updated",
      "idx_tickets_queue_option",
      "idx_tickets_queue_chatbot",
      "idx_queue_options_parent_option",
      "idx_queue_options_queue_parent"
    ]) {
      await queryInterface.removeIndex(name.includes("tickets") ? "Tickets" : "QueueOptions", name);
    }
  }
};
