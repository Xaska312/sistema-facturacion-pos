import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { DialogComponent } from '../../shared/ui/dialog.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { AccessApi, groupByModule } from '../../core/api/access.api';
import { Permission, Role } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { permissionGate } from '../../shared/business-types';
import { toggleIn } from '../members/assignable';
import { ConfirmService } from '../../shared/confirm';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { ROLE_CODE_PATTERN, roleCodeFrom } from './role-code';

const MODULE_LABEL: Record<string, string> = {
  organization: 'Organización',
  access: 'Usuarios y roles',
  catalog: 'Catálogo',
  parties: 'Clientes y proveedores',
  inventory: 'Inventario',
  purchases: 'Compras',
  expenses: 'Gastos',
  finance: 'Finanzas',
  pharmacy: 'Farmacia',
  cash: 'Caja',
  sales: 'Ventas',
  credit: 'Fiados',
  orders: 'Pedidos',
  quotes: 'Cotizaciones',
  reporting: 'Reportes',
  audit: 'Auditoría',
};

@Component({
  selector: 'app-roles',
  imports: [FormsModule, ButtonComponent, DialogComponent, AppInputDirective, PageHeaderComponent, StatusBadgeComponent],
  template: `
    <app-page-header title="Roles y permisos"
                     description="Qué puede hacer cada persona. Los roles del sistema no se pueden cambiar; crea los tuyos.">
      <app-button label="Nuevo rol" icon="pi pi-plus" (clicked)="openCreate()" />
    </app-page-header>

    <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      @for (role of roles(); track role.id) {
        <article class="card p-4 flex flex-col gap-2">
          <header class="flex items-start justify-between gap-2">
            <div>
              <h2 class="font-bold tracking-tight">{{ role.name }}</h2>
            </div>
            @if (role.systemRole) {
              <app-status-badge status="system" />
            }
          </header>
          <p class="text-sm text-muted">{{ role.description ?? '' }}</p>
          <p class="text-xs text-muted">{{ role.permissions.length }} permisos · {{ role.memberCount }} usuario(s)</p>
          <div class="flex gap-2 mt-auto">
            @if (role.editable) {
              <app-button label="Editar" size="small" [text]="true" (clicked)="openEdit(role)" />
            } @else {
              <span class="text-xs text-muted">No editable</span>
            }
            @if (!role.systemRole) {
              <app-button label="Eliminar" size="small" [text]="true" severity="danger"
                        [disabled]="role.memberCount > 0" (clicked)="remove(role)" />
            }
          </div>
        </article>
      }
    </div>

    <app-dialog [(visible)]="dialogOpen" [modal]="true" [header]="editing() ? 'Editar rol' : 'Nuevo rol'"
              [style]="{ width: '40rem' }">
      <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Nombre</span>
          <input appInput [ngModel]="name" (ngModelChange)="setName($event)" placeholder="Supervisor de caja" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Descripción</span>
          <input appInput [(ngModel)]="description" />
        </label>
        <p class="text-xs text-muted">Solo puedes otorgar permisos que tú tienes.</p>
        <div class="grid gap-3 md:grid-cols-2 max-h-80 overflow-y-auto">
          @for (group of groups(); track group.module) {
            <fieldset>
              <legend class="text-sm font-medium mb-1">{{ moduleLabel(group.module) }}</legend>
              @for (permission of group.permissions; track permission.code) {
                <label class="flex items-start gap-2 py-1 text-sm" [class.opacity-50]="!auth.hasPermission(permission.code)">
                  <input type="checkbox" class="mt-1" [checked]="selected().has(permission.code)"
                         [disabled]="!auth.hasPermission(permission.code)"
                         (change)="selected.set(toggle(selected(), permission.code))" />
                  <span>{{ permission.description }}
                    @if (offReason(permission.code); as reason) {
                      <span class="text-xs text-muted">({{ reason }})</span>
                    }
                  </span>
                </label>
              }
            </fieldset>
          }
        </div>
        @if (!editing()) {
          <details class="text-sm">
            <summary class="cursor-pointer text-muted min-h-11 inline-flex items-center">Opciones avanzadas</summary>
            <label class="flex flex-col gap-1 mt-1">
              <span class="font-medium">Código interno</span>
              <input appInput [ngModel]="code" (ngModelChange)="setCode($event)" aria-describedby="role-code-help" />
              <span id="role-code-help" class="text-xs text-muted">Se arma solo con el nombre. Cámbialo solo si ya existe
                otro rol con el mismo código (letras, números y _).</span>
            </label>
          </details>
        }
        <div class="flex justify-end gap-2">
          <app-button label="Cancelar" [text]="true" severity="secondary" (clicked)="dialogOpen = false" />
          <app-button label="Guardar" [loading]="saving()" [disabled]="!canSave()" (clicked)="save()" />
        </div>
      </div>
    </app-dialog>
  `,
})
export class RolesComponent implements OnInit {
  private readonly api = inject(AccessApi);
  private readonly messages = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly auth = inject(AuthService);

  /**
   * Permiso de un módulo apagado (Fase 12a) o de una función que el plan no incluye (decisión 288): no está en la
   * sesión, por eso sale deshabilitado.
   */
  protected offReason(code: string): string | null {
    const gate = permissionGate(code);
    if (gate === null || this.auth.hasPermission(gate)) {
      return null;
    }
    return gate.startsWith('plan:') ? 'tu plan no lo incluye' : 'módulo apagado en Ajustes';
  }

  protected readonly roles = signal<Role[]>([]);
  protected readonly permissions = signal<Permission[]>([]);
  protected readonly groups = computed(() => groupByModule(this.permissions()));
  protected readonly selected = signal<Set<string>>(new Set());
  protected readonly editing = signal<Role | null>(null);
  protected readonly saving = signal(false);
  protected readonly toggle = toggleIn;
  protected dialogOpen = false;
  protected code = '';
  protected name = '';
  /** Si el usuario escribió el código a mano, ya no se arma con el nombre. */
  private codeEdited = false;
  protected description = '';

  ngOnInit(): void {
    this.load();
    this.api.permissions().subscribe((list) => this.permissions.set(list));
  }

  protected moduleLabel(module: string): string {
    return MODULE_LABEL[module] ?? module;
  }

  protected canSave(): boolean {
    const codeOk = this.editing() !== null || ROLE_CODE_PATTERN.test(this.code);
    return codeOk && this.name.trim().length > 0 && this.selected().size > 0;
  }

  load(): void {
    this.api.roles().subscribe((list) => this.roles.set(list));
  }

  setName(value: string): void {
    this.name = value;
    if (!this.editing() && !this.codeEdited) {
      this.code = roleCodeFrom(value);
    }
  }

  setCode(value: string): void {
    this.code = value;
    this.codeEdited = true;
  }

  openCreate(): void {
    this.editing.set(null);
    this.code = '';
    this.codeEdited = false;
    this.name = '';
    this.description = '';
    this.selected.set(new Set());
    this.dialogOpen = true;
  }

  openEdit(role: Role): void {
    this.editing.set(role);
    this.name = role.name;
    this.description = role.description ?? '';
    this.selected.set(new Set(role.permissions));
    this.dialogOpen = true;
  }

  save(): void {
    const input = { name: this.name.trim(), description: this.description.trim() || null, permissions: [...this.selected()] };
    const current = this.editing();
    this.saving.set(true);
    const request = current ? this.api.updateRole(current.id, input) : this.api.createRole(this.code.trim(), input);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogOpen = false;
        this.messages.add({ severity: 'success', summary: 'Rol guardado',
          detail: 'Los usuarios con este rol verán el cambio al renovar su sesión (máx. 15 min).' });
        this.load();
      },
      error: () => this.saving.set(false),
    });
  }

  remove(role: Role): void {
    this.confirm.ask({
      header: 'Eliminar rol',
      message: `¿Eliminar el rol ${role.name}? Esta acción no se puede deshacer.`,
      acceptLabel: 'Eliminar rol',
      danger: true,
      accept: () => this.api.deleteRole(role.id).subscribe(() => this.load()),
    });
  }
}
