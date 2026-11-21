import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";

import { IPC, type ChatEvent, type RendrApi } from "../shared/api.ts";

const api: RendrApi = {
  chooseProject: () => ipcRenderer.invoke(IPC.chooseProject),
  chooseFiles: () => ipcRenderer.invoke(IPC.chooseFiles),
  pathForFile: (file) => webUtils.getPathForFile(file),
  chat: {
    providers: (refresh) => ipcRenderer.invoke(IPC.chatProviders, refresh === true),
    start: (options) => ipcRenderer.invoke(IPC.chatStart, options),
    send: (threadId, text, attachments) => ipcRenderer.invoke(IPC.chatSend, threadId, text, attachments ?? []),
    setModel: (threadId, model) => ipcRenderer.invoke(IPC.chatSetModel, threadId, model),
    setEffort: (threadId, effort) => ipcRenderer.invoke(IPC.chatSetEffort, threadId, effort),
    setApprovals: (threadId, mode) => ipcRenderer.invoke(IPC.chatSetApprovals, threadId, mode),
    usage: (provider, account) => ipcRenderer.invoke(IPC.chatUsage, provider, account),
    interrupt: (threadId) => ipcRenderer.invoke(IPC.chatInterrupt, threadId),
    respond: (threadId, approvalId, decision) => ipcRenderer.invoke(IPC.chatRespond, threadId, approvalId, decision),
    stopTask: (threadId, taskId) => ipcRenderer.invoke(IPC.chatStopTask, threadId, taskId),
    close: (threadId) => ipcRenderer.invoke(IPC.chatClose, threadId),
    onEvent: (listener) => {
      const handler = (_event: IpcRendererEvent, chatEvent: ChatEvent) => listener(chatEvent);
      ipcRenderer.on(IPC.chatEvent, handler);
      return () => ipcRenderer.removeListener(IPC.chatEvent, handler);
    },
  },
  accounts: {
    list: (refresh) => ipcRenderer.invoke(IPC.accountsList, refresh === true),
    add: (provider, name) => ipcRenderer.invoke(IPC.accountsAdd, provider, name),
    remove: (id) => ipcRenderer.invoke(IPC.accountsRemove, id),
    signIn: (id) => ipcRenderer.invoke(IPC.accountsSignIn, id),
    cancelSignIn: (id) => ipcRenderer.invoke(IPC.accountsCancelSignIn, id),
  },
  outputs: {
    list: (projectDir, since) => ipcRenderer.invoke(IPC.outputsList, projectDir, since),
    open: (projectDir, path) => ipcRenderer.invoke(IPC.outputsOpen, projectDir, path),
  },
  history: {
    list: () => ipcRenderer.invoke(IPC.historyList),
    save: (chat) => ipcRenderer.invoke(IPC.historySave, chat),
    delete: (id) => ipcRenderer.invoke(IPC.historyDelete, id),
  },
  gpu: {
    status: () => ipcRenderer.invoke(IPC.gpuStatus),
    start: () => ipcRenderer.invoke(IPC.gpuStart),
    stop: () => ipcRenderer.invoke(IPC.gpuStop),
  },
};

contextBridge.exposeInMainWorld("rendr", api);
