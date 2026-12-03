import { ActivatedRoute, Params, Router } from '@angular/router';

/** Writes a choice of the current page into its address, so that reloading or sharing it keeps the choice. */
export function keepInUrl(router: Router, route: ActivatedRoute, queryParams: Params): void {
  void router.navigate([], { relativeTo: route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
}
