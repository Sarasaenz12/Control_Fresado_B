import type { CookieOptions, Request, Response } from 'express';

export interface RefreshCookieConfig {
  name: string;
  /** Rutas a las que viaja la cookie: solo las de sesión. */
  path: string;
  secure: boolean;
  maxAgeSeconds: number;
}

/**
 * El token de refresco va únicamente en una cookie HttpOnly (JavaScript no puede leerla, así un XSS no la roba) y
 * limitada a las rutas de sesión, para que no viaje en el resto de las peticiones.
 */
export class RefreshCookie {
  private readonly options: CookieOptions;

  constructor(private readonly config: RefreshCookieConfig) {
    this.options = {
      httpOnly: true,
      secure: config.secure,
      sameSite: 'strict',
      path: config.path,
    };
  }

  read(req: Request): string | undefined {
    return (req.cookies as Record<string, string> | undefined)?.[
      this.config.name
    ];
  }

  write(res: Response, token: string) {
    res.cookie(this.config.name, token, {
      ...this.options,
      maxAge: this.config.maxAgeSeconds * 1000,
    });
  }

  clear(res: Response) {
    res.clearCookie(this.config.name, this.options);
  }
}
