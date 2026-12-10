# ERP Recrea't

Aplicació interna de Recrea't per gestionar escoles, activitats, monitors, alumnes i assistència
(i, per fases, treballadors, tresoreria i integracions).

## Arquitectura

- **Frontend:** React + TypeScript (Vite), web responsive (mòbil i ordinador). Allotjat a Netlify.
- **Backend:** Supabase (regió UE): Postgres, autenticació amb correu i contrasenya, Row Level Security, Storage i Edge Functions.
- **Permisos:** a la base de dades (RLS), no només a la interfície.
  - `admin`: accés total i gestió d'usuaris.
  - `coordinador`: per a cada mòdul `none` / `read` / `write`, i opcionalment limitat a unes escoles.
  - `monitor`: només veu les seves activitats i hi pot passar llista.

## Fases

1. **Nucli (fet):** usuaris i rols, escoles, activitats, monitors, alumnes, inscripcions, passar llista, festius,
   avisos de llistes sense passar i alumnes amb faltes seguides.
2. Assistència: avisos per correu, importació de les llistes del Drive, exportació a Excel.
3. Treballadors: fitxa completa, documents firmats, calendari i avaluació de visites, tasques de coordinadors.
4. Tresoreria: acollides i imports, cobraments, impagats, nòmines, substitucions, material, remeses.
5. Integracions: Holded, banc, Playoff, Google Drive.

## Desenvolupament local

```bash
npm install
npx supabase start            # cal Docker
cp .env.example .env.local    # posa-hi la URL i la clau anon que mostra supabase start
npm run dev
```

El primer usuari que es registra a un projecte buit es converteix en administrador.

## Desplegament

1. Crear projecte a Supabase (regió UE) i aplicar `supabase/migrations/`.
2. Desplegar la funció `supabase/functions/admin-users`.
3. A Netlify: build `npm run build`, carpeta `dist`, variables `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY`.
4. A Supabase Auth: desactivar el registre públic (els usuaris els crea l'administrador) i posar la URL de Netlify com a Site URL.

## Dades inicials

`scripts/gen_seed.py` genera escoles, activitats i monitors a partir del full "Monitors per activitat 26-27"
exportat com a TSV. Les dades personals no es desen al repositori (`supabase/dades/` i `scripts/*.tsv` estan a `.gitignore`).
