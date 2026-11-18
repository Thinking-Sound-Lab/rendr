import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

import { IPC, type ChatEvent, type RendrApi } from "../shared/api.ts";

const api: RendrApi = {
  chooseProject: () => ipcRenderer.invoke(IPC.chooseProject),
  chooseScene: (defaultPath) => ipcRenderer.invoke(IPC.chooseScene, defaultPath),
  checkScene: (path) => ipcRenderer.invoke(IPC.checkScene, path),
  chat: {
    providers: () => ipcRenderer.invoke(IPC.chatProviders),
    start: (options) => ipcRenderer.invoke(IPC.chatStart, options),
    send: (threadId, text) => ipcRenderer.invoke(IPC.chatSend, threadId, text),
    setModel: (threadId, model) => ipcRenderer.invoke(IPC.chatSetModel, threadId, model),
    interrupt: (threadId) => ipcRenderer.invoke(IPC.chatInterrupt, threadId),
    respond: (threadId, approvalId, decision) => ipcRenderer.invoke(IPC.chatRespond, threadId, approvalId, decision),
    close: (threadId) => ipcRenderer.invoke(IPC.chatClose, threadId),
    onEvent: (listener) => {
      const handler = (_event: IpcRendererEvent, chatEvent: ChatEvent) => listener(chatEvent);
      ipcRenderer.on(IPC.chatEvent, handler);
      return () => ipcRenderer.removeListener(IPC.chatEvent, handler);
    },
  },
  gpu: {
    status: () => ipcRenderer.invoke(IPC.gpuStatus),
    start: () => ipcRenderer.invoke(IPC.gpuStart),
    stop: () => ipcRenderer.invoke(IPC.gpuStop),
  },
};

contextBridge.exposeInMainWorld("rendr", api);
