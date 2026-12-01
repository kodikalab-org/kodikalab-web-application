import { Component, inject } from '@angular/core';
import { Session } from '../../core/session';
import { AgentChat } from '../../shared/agent-chat/agent-chat';

@Component({
  selector: 'app-asistente',
  imports: [AgentChat],
  templateUrl: './asistente.html',
  host: { class: 'block' },
})
export class Asistente {
  protected readonly session = inject(Session);
}
