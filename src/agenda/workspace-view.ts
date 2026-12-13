import { createElement, type ComponentProps } from "react";
import { viewFor } from "../workspace/views";
import AgendaDayFrame from "../workspace/views/AgendaDayFrame";
import AgendaDisplay from "../workspace/views/AgendaDisplay";
import AgendaScheduleFields from "../workspace/views/AgendaScheduleFields";
import { AgendaTools } from "./AgendaTools";
import { AgendaList, AgendaOverview, AgendaToolbar } from "./AgendaLists";

export { mountTimetable } from "./Timetable";

export const agendaViews = {
  AgendaDisplay(
    host: HTMLElement,
    props: ComponentProps<typeof AgendaDisplay>,
  ) {
    viewFor(host).render(createElement(AgendaDisplay, props));
  },
  AgendaToolbar(
    host: HTMLElement,
    props: ComponentProps<typeof AgendaToolbar>,
  ) {
    viewFor(host).render(createElement(AgendaToolbar, props));
  },
  AgendaTools(host: HTMLElement, props: ComponentProps<typeof AgendaTools>) {
    viewFor(host).render(createElement(AgendaTools, props));
  },
  AgendaList(host: HTMLElement, props: ComponentProps<typeof AgendaList>) {
    viewFor(host).render(createElement(AgendaList, props));
  },
  AgendaOverview(
    host: HTMLElement,
    props: ComponentProps<typeof AgendaOverview>,
  ) {
    viewFor(host).render(createElement(AgendaOverview, props));
  },
  AgendaDayFrame(host: HTMLElement) {
    viewFor(host).render(createElement(AgendaDayFrame));
  },
  AgendaScheduleFields(host: HTMLElement, props: { prefix: string }) {
    viewFor(host).render(createElement(AgendaScheduleFields, props));
  },
};
