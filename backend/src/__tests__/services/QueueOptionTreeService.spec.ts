import {
  findQueueOption,
  isExternalConversationClosureMessage,
  normalizeQueueSelection,
  sortQueueOptions
} from "../../services/QueueOptionService/QueueOptionTreeService";

describe("QueueOptionTreeService", () => {
  const options: any[] = [
    { id: 10, option: "2", title: "Iluminação pública" },
    { id: 11, option: "1", title: "Água" }
  ];

  it("normaliza acentos, espaços e colchetes", () => {
    expect(normalizeQueueSelection("[ Iluminação Pública ]")).toBe(
      "iluminacao publica"
    );
  });

  it("aceita número, título ou identificador", () => {
    expect(findQueueOption(options, "1").id).toBe(11);
    expect(findQueueOption(options, "iluminação pública").id).toBe(10);
    expect(findQueueOption(options, "11").id).toBe(11);
  });

  it("ordena opções numéricas sem alterar a lista original", () => {
    const sorted = sortQueueOptions(options);
    expect(sorted.map(option => option.option)).toEqual(["1", "2"]);
    expect(options[0].option).toBe("2");
  });

  it("identifica finalização enviada por outro sistema sem fechar negativas", () => {
    expect(isExternalConversationClosureMessage("Seu chamado foi finalizado.")).toBe(
      true
    );
    expect(isExternalConversationClosureMessage("Meu chamado não foi finalizado")).toBe(
      false
    );
  });
});
