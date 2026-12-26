// src/domain/services/router-service.ts
import type { Movimiento, TipoMovimiento } from '../entities/movimiento';
import type { RouterRepository } from '../repositories/router-repository';
import type { MovimientoRepository } from '../repositories/movimiento-repository';
import type { Router, TipoRouter, EstadoRouter, Agencia } from '../entities/router';

export class RouterService {
  constructor(
    private routers: RouterRepository,
    private movimientos: MovimientoRepository,
    private getRouterRepo: (a: Agencia) => RouterRepository,
    private getMovRepo: (a: Agencia) => MovimientoRepository,
  ) {}

  private async registrar(
    tipo: TipoMovimiento,
    router: Router,
    usuario: string,
    extra: Partial<Movimiento> = {},
  ): Promise<void> {
    const mov: Movimiento = {
      id: crypto.randomUUID(),
      tipo,
      routerSerial: router.serial,
      routerTipo: router.tipo,
      fecha: Date.now(),
      agencia: router.agencia,
      usuario,
      ...extra,
    };
    await this.movimientos.save(mov);
  }

  /** Registrar un router nuevo que entra a bodega. */
  async registrarNuevo(params: {
    serial: string;
    tipo: TipoRouter;
    fabricante?: string;
    tecnologia?: string;
    lote?: string;
    usuario: string;
    agencia: Agencia;
  }): Promise<Router> {
    const yaExiste = await this.routers.getBySerial(params.serial);
    if (yaExiste) throw new Error(`Serial ${params.serial} ya existe`);

    const ahora = Date.now();
    const router: Router = {
      id: crypto.randomUUID(),
      serial: params.serial,
      tipo: params.tipo,
      estado: 'nuevo',
      ubicacion: 'oficina',
      agencia: params.agencia,
      fabricante: params.fabricante,
      tecnologia: params.tecnologia,
      lote: params.lote,
      fechaIngreso: ahora,
      creadoEn: ahora,
      actualizadoEn: ahora,
    };
    await this.routers.save(router);
    await this.registrar('registro_nuevo', router, params.usuario);
    return router;
  }

  /** Registrar retorno de un router que vuelve del campo. */
  async registrarRetorno(params: {
    serial: string;
    tipo: TipoRouter;
    fabricante?: string;
    cliente?: string;
    tecnico?: string;
    motivo?: string;
    destino: 'optimo' | 'a_revisar' | 'segunda';
    usuario: string;
    agencia: Agencia;
    
  }): Promise<Router> {
    const ahora = Date.now();
    let router = await this.routers.getBySerial(params.serial);

    if (router) {
      const todos = (await this.routers.getAll()).filter(r => r.serial === params.serial);
      if (todos.length > 1) {
        const original = todos.find(r => r.agencia === 'lomas' && r.ubicacion === null);
        router = original ?? todos.sort((a, b) => b.actualizadoEn - a.actualizadoEn)[0];
      }
    }

    const nuevoEstado: EstadoRouter =
      params.destino === 'optimo' ? 'optimo' : 'en_revision';
    const quedaDisponible = params.destino === 'optimo';

    const routerLomasRepo = this.getRouterRepo('lomas');
    const movLomasRepo = this.getMovRepo('lomas');
    const clonLomas = await routerLomasRepo.getBySerial(params.serial);
    const agenciaOrigen: Agencia = clonLomas ? 'lomas' : 'paraiso';

    if (router) {
      router.estado = nuevoEstado;
      router.ubicacion = 'oficina';
      router.clienteActual = quedaDisponible ? undefined : params.cliente ?? undefined;
      router.tecnicoActual = quedaDisponible ? undefined : params.tecnico ?? undefined;
      router.agencia = params.agencia;
      router.motivoUso = quedaDisponible ? undefined : params.motivo;
      if (params.fabricante) router.fabricante = params.fabricante;
      router.actualizadoEn = ahora;
    } else {
      router = {
        id: crypto.randomUUID(),
        serial: params.serial,
        tipo: params.tipo,
        estado: nuevoEstado,
        ubicacion: 'oficina',
        agencia: params.agencia,
        fabricante: params.fabricante,
        clienteActual: quedaDisponible ? undefined : params.cliente ?? undefined,
        tecnicoActual: quedaDisponible ? undefined : params.tecnico ?? undefined,
        motivoUso: quedaDisponible ? undefined : params.motivo,
        fechaIngreso: ahora,
        creadoEn: ahora,
        actualizadoEn: ahora,
      };
    }
    await this.routers.save(router);
    await this.registrar('retorno', router, params.usuario, {
      cliente: params.cliente,
      tecnico: params.tecnico,
      motivo: params.motivo,
      destino: params.destino,
      agenciaOrigen,
    });

    if (clonLomas) {
      await routerLomasRepo.delete(clonLomas.id);
      const movEspejo: Movimiento = {
        id: crypto.randomUUID(),
        tipo: 'retorno',
        routerSerial: router.serial,
        routerTipo: router.tipo,
        agencia: 'paraiso',
        usuario: params.usuario,
        cliente: params.cliente,
        tecnico: params.tecnico,
        motivo: params.motivo,
        destino: params.destino,
        fecha: ahora,
      };
      await movLomasRepo.save(movEspejo);
    }

    return router;
  }

  /** Registrar salida: el técnico se lleva el router. */
  async registrarSalida(params: {
    serial: string;
    tecnico: string;
    motivo: string;
    usuario: string;
    fecha: number;
  }): Promise<Router> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    router.ubicacion = 'campo';
    router.tecnicoActual = params.tecnico;
    router.motivoUso = params.motivo;
    router.fechaSalida = params.fecha;
    router.actualizadoEn = Date.now();
    await this.routers.save(router);
    await this.registrar('salida', router, params.usuario, {
      tecnico: params.tecnico,
      motivo: params.motivo,
      fecha: params.fecha,
    });
    return router;
  }

  /** Asignar cliente a un router que ya salió. */
  async asignarCliente(params: {
    serial: string;
    cliente: string;
    motivo: string;
    usuario: string;
  }): Promise<Router> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    router.clienteActual = params.cliente;
    router.motivoUso = params.motivo;
    router.actualizadoEn = Date.now();
    await this.routers.save(router);
    await this.registrar('asignacion_cliente', router, params.usuario, {
      cliente: params.cliente,
      tecnico: router.tecnicoActual,
      motivo: params.motivo,
    });
    return router;
  }

  async desasignarTecnico(params: {
    serial: string;
    usuario: string;
  }): Promise<Router> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    const tecnicoSnapshot = router.tecnicoActual;
    const clienteSnapshot = router.clienteActual;

    router.ubicacion = 'oficina';
    router.tecnicoActual = undefined;
    router.clienteActual = undefined;
    router.actualizadoEn = Date.now();
    await this.routers.save(router);
    await this.registrar('desasignacion', router, params.usuario, {
      tecnico: tecnicoSnapshot,
      cliente: clienteSnapshot,
    });
    return router;
  }

  /** Registrar revisión: pasa de en_revision a optimo o dañado. */
  async registrarRevision(params: {
    serial: string;
    resultado: 'optimo' | 'merma';
    detalle?: string;
    nuevoTipo?: TipoRouter;
    fecha?: number;
    usuario: string;
  }): Promise<Router> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    const clienteSnapshot = router.clienteActual;
    const tecnicoSnapshot = router.tecnicoActual;

    let caracteristicaPerdida: 'cable' | 'internet' | undefined;
      if (params.nuevoTipo && params.nuevoTipo !== router.tipo) {
        if (router.tipo === 'duo' && params.nuevoTipo === 'internet') caracteristicaPerdida = 'cable';
        if (router.tipo === 'duo' && params.nuevoTipo === 'cable') caracteristicaPerdida = 'internet';
      }
    const tipoOriginal = router.tipo;

    const movs = await this.movimientos.getBySerial(params.serial);
    const ultimoRetorno = movs
      .filter(m => m.tipo === 'retorno')
      .sort((a, b) => b.fecha - a.fecha)[0];

    router.estado = params.resultado === 'optimo' ? 'optimo' : 'dañado';

    if (params.resultado === 'optimo') {
      router.clienteActual = undefined;
      router.tecnicoActual = undefined;
      router.motivoUso = undefined;
      if (params.nuevoTipo && params.nuevoTipo !== router.tipo) {
        router.tipo = params.nuevoTipo;
      }
    }

    router.actualizadoEn = Date.now();
    await this.routers.save(router);

    const tipo: TipoMovimiento = params.resultado === 'optimo' ? 'revision' : 'merma';
    await this.registrar(tipo, router, params.usuario, {
      routerTipo: tipoOriginal,
      detalle: params.detalle,
      resultado: params.resultado,
      cliente: clienteSnapshot,
      tecnico: tecnicoSnapshot,
      fechaRetorno: ultimoRetorno?.fecha,
      caracteristicaPerdida,
      fecha: params.fecha ?? Date.now(),
    });
    return router;
  }

  async registrarSalidaExterna(params: {
    serial: string;
    usuario: string;
  }): Promise<Router> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    router.estado = 'salida_externa';
    router.actualizadoEn = Date.now();
    await this.routers.save(router);

    await this.registrar('salida_externa', router, params.usuario);
    return router;
  }

  async transferirALomasMasivo(params: {
    seriales: string[];
    usuario: string;
  }): Promise<{ exitosos: number; fallidos: number }> {
    const routerLomas = this.getRouterRepo('lomas');
    const movLomas = this.getMovRepo('lomas');
    let exitosos = 0;

    for (const serial of params.seriales) {
      const router = await this.routers.getBySerial(serial);
      if (!router) continue;

      const ahora = Date.now();

      // Original: sigue en Paraíso, solo sale de oficina
      router.ubicacion = null;
      router.actualizadoEn = ahora;
      await this.routers.save(router);

      const mov: Movimiento = {
        id: crypto.randomUUID(),
        tipo: 'transferencia_lomas',
        routerSerial: router.serial,
        routerTipo: router.tipo,
        agencia: 'lomas',
        usuario: params.usuario,
        fecha: ahora,
      };
      await this.movimientos.save(mov);

      const existenteLomas = await routerLomas.getBySerial(router.serial);

      const clon: Router = {
        ...router,
        id: existenteLomas ? existenteLomas.id : crypto.randomUUID(),
        agencia: 'lomas',
        ubicacion: 'oficina',
        tecnicoActual: undefined,
        creadoEn: existenteLomas ? existenteLomas.creadoEn : ahora,
        actualizadoEn: ahora,
      };
      await routerLomas.save(clon);

      if (!existenteLomas) {
        const movEspejo: Movimiento = {
          id: crypto.randomUUID(),
          tipo: 'entrada_lomas',
          routerSerial: clon.serial,
          routerTipo: clon.tipo,
          agencia: 'paraiso',
          usuario: params.usuario,
          fecha: ahora,
        };
        await movLomas.save(movEspejo);
      }

      exitosos++;
    }
    return { exitosos, fallidos: params.seriales.length - exitosos };
  }

  async transferirALomas(params: {
    serial: string;
    usuario: string;
    tecnico?: string;
  }): Promise<void> {
    const router = await this.routers.getBySerial(params.serial);
    if (!router) throw new Error(`Serial ${params.serial} no existe`);

    router.ubicacion = null;
    router.tecnicoActual = params.tecnico;
    router.actualizadoEn = Date.now();
    await this.routers.save(router);

    await this.registrar('transferencia_lomas', router, params.usuario, {
      agencia: 'lomas',
      tecnico: params.tecnico,
    });

    const routerLomasRepo = this.getRouterRepo('lomas');
    const movLomasRepo = this.getMovRepo('lomas');

    // 👇 Revisar si ya existe el clon en Lomas
    const existenteLomas = await routerLomasRepo.getBySerial(params.serial);

    const ahora = Date.now();
    const clon: Router = {
      ...router,
      id: existenteLomas ? existenteLomas.id : crypto.randomUUID(),
      agencia: 'lomas',
      ubicacion: params.tecnico ? 'campo' : 'oficina',
      tecnicoActual: params.tecnico,
      creadoEn: existenteLomas ? existenteLomas.creadoEn : ahora,
      actualizadoEn: ahora,
    };
    await routerLomasRepo.save(clon);

    // Solo registrar el movimiento de entrada si es un clon nuevo
    if (!existenteLomas) {
      const movEspejo: Movimiento = {
        id: crypto.randomUUID(),
        tipo: 'entrada_lomas',
        routerSerial: clon.serial,
        routerTipo: clon.tipo,
        agencia: 'paraiso',
        tecnico: params.tecnico,
        usuario: params.usuario,
        fecha: ahora,
      };
      await movLomasRepo.save(movEspejo);
    }
  }

  async devolverAParaiso(params: {
    serial: string;
    usuario: string;
  }): Promise<void> {
    // Clon en Lomas (el repo actual es Lomas)
    const clon = await this.routers.getBySerial(params.serial);
    if (!clon) throw new Error(`Serial ${params.serial} no existe en esta agencia`);

    const routerParaisoRepo = this.getRouterRepo('paraiso');
    const movParaisoRepo = this.getMovRepo('paraiso');
    const movLomasRepo = this.getMovRepo('lomas');

    const original = await routerParaisoRepo.getBySerial(params.serial);

    const ahora = Date.now();

    // 1. Borrar clon de Lomas
    await this.routers.delete(clon.id);

    // 2. Reactivar original en Paraíso
    if (original) {
      original.ubicacion = 'oficina';
      original.clienteActual = undefined;
      original.tecnicoActual = undefined;
      original.actualizadoEn = ahora;
      await routerParaisoRepo.save(original);
    } else {
      // Por si el original no existe (raro)
      const nuevo: Router = {
        ...clon,
        id: crypto.randomUUID(),
        agencia: 'paraiso',
        ubicacion: 'oficina',
        clienteActual: undefined,
        tecnicoActual: undefined,
        actualizadoEn: ahora,
      };
      await routerParaisoRepo.save(nuevo);
    }

    // 3. Movimiento en Paraíso
    const movParaiso: Movimiento = {
      id: crypto.randomUUID(),
      tipo: 'devolucion_paraiso',
      routerSerial: params.serial,
      routerTipo: clon.tipo,
      agencia: 'paraiso',
      usuario: params.usuario,
      fecha: ahora,
    };
    await movParaisoRepo.save(movParaiso);

    // 4. Movimiento espejo en Lomas
    const movLomas: Movimiento = {
      id: crypto.randomUUID(),
      tipo: 'devolucion_paraiso',
      routerSerial: params.serial,
      routerTipo: clon.tipo,
      agencia: 'lomas',
      usuario: params.usuario,
      fecha: ahora,
    };
    await movLomasRepo.save(movLomas);
  }
}
