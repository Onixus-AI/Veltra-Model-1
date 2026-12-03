"""Website studio endpoints. Every route checks the person's session and studio plan first."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Response, Security

from studio_assets import decode_data_url, fill_images, logo_prompt
from studio_build import BuildFailed, build_site, validate_intake
from studio_render import render_site
from studio_core import studio_entitled
from studio_crawl import crawl_site

CONTENT_TYPES = {"html": "text/html; charset=utf-8", "css": "text/css; charset=utf-8",
                 "xml": "application/xml; charset=utf-8", "txt": "text/plain; charset=utf-8"}


def create_router(get_principal, bearer, supabase_request, complete_chat,
                  generate_image=None, store_asset=None, fetch_page=None, resolve_host=None):
    """generate_image(credentials, prompt) -> data URL; store_asset(path, data, type) -> public URL;
    fetch_page(url) -> (status, body); resolve_host(host) -> [ip] (tests only; defaults to DNS).
    Each is optional; without it that feature is skipped."""
    router = APIRouter(prefix="/v1/studio", tags=["studio"])


    async def require_studio(credentials) -> dict[str, Any]:
        value = await get_principal(credentials)
        if not value.get("user_id") or not value.get("organization_id"):
            raise HTTPException(403, "Sign in to Onixus Workspace to use the website studio.")
        wallets = await supabase_request(
            "credit_wallets",
            params={"organization_id": f"eq.{value['organization_id']}", "select": "plan_name", "limit": "1"},
        )
        plan = wallets[0].get("plan_name") if isinstance(wallets, list) and wallets else None
        if not studio_entitled(plan):
            raise HTTPException(403, "The website studio is included with the Creator and Dev plans.")
        return value

    def rows_of(result: Any) -> list[dict[str, Any]]:
        if isinstance(result, list):
            return result
        return [result] if isinstance(result, dict) else []

    @router.post("/projects", status_code=201)
    async def create_project(body: dict[str, Any], credentials=Security(bearer)):
        value = await require_studio(credentials)
        try:
            brief = validate_intake(body)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        rows = rows_of(await supabase_request(
            "studio_projects",
            method="POST",
            params={"select": "*"},
            payload={
                "organization_id": value["organization_id"],
                "user_id": value["user_id"],
                "name": brief["business_name"],
                "brief": brief,
                "status": "draft",
            },
        ))
        if not rows:
            raise HTTPException(503, "The website studio could not save this project.")
        return rows[0]

    async def load_project(project_id: str, value: dict[str, Any]) -> dict[str, Any]:
        rows = rows_of(await supabase_request(
            "studio_projects",
            params={"id": f"eq.{project_id}", "organization_id": f"eq.{value['organization_id']}", "select": "*", "limit": "1"},
        ))
        if not rows:
            raise HTTPException(404, "Project not found.")
        return rows[0]

    async def save_logo(project: dict[str, Any], content_type: str, data: bytes) -> dict[str, Any]:
        if store_asset is None:
            raise HTTPException(503, "Logo storage is not available yet.")
        extension = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[content_type]
        url = await store_asset(f"{project['id']}/logo-{uuid4().hex[:12]}.{extension}", data, content_type)
        brief = {**(project.get("brief") or {}), "logo_url": url}
        rows = rows_of(await supabase_request("studio_projects", method="PATCH",
                                              params={"id": f"eq.{project['id']}", "select": "*"},
                                              payload={"brief": brief}))
        return {"logo_url": url, "project": rows[0] if rows else None}

    @router.post("/projects/{project_id}/logo")
    async def upload_logo(project_id: str, body: dict[str, Any], credentials=Security(bearer)):
        """Client uploads a PNG, JPEG or WebP logo as a data URL. The bytes are checked, not the file name."""
        value = await require_studio(credentials)
        project = await load_project(project_id, value)
        try:
            content_type, data = decode_data_url(str(body.get("data_url", "")))
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        return await save_logo(project, content_type, data)

    @router.post("/projects/{project_id}/logo/generate")
    async def generate_logo(project_id: str, credentials=Security(bearer)):
        value = await require_studio(credentials)
        project = await load_project(project_id, value)
        if generate_image is None:
            raise HTTPException(503, "Logo creation is not available yet.")
        brief = project.get("brief") or {}
        prompt = logo_prompt(brief.get("business_name", "the business"), brief.get("goal", ""),
                             brief.get("look", "clean"), (brief.get("colors") or {}).get("primary"))
        try:
            content_type, data = decode_data_url(await generate_image(credentials, prompt))
        except ValueError as error:
            raise HTTPException(502, "The logo could not be created. Try again or upload your own.") from error
        return await save_logo(project, content_type, data)

    @router.post("/projects/{project_id}/build")
    async def build_project(project_id: str, credentials=Security(bearer)):
        value = await require_studio(credentials)
        project = await load_project(project_id, value)
        if project.get("status") == "building":
            raise HTTPException(409, "This site is already being built.")
        try:
            intake = validate_intake(project.get("brief"))
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        logo_url = (project.get("brief") or {}).get("logo_url")

        if intake.get("existing_site_url") and fetch_page is not None:
            try:
                facts = await crawl_site(intake["existing_site_url"], fetch_page, resolve_host)
            except ValueError as error:
                raise HTTPException(422, f"Could not read your current website: {error}") from error
            facts.pop("source", None)
            intake["current_site_facts"] = facts

        async def complete(messages):
            return await complete_chat(credentials, messages)

        async def fill(spec):
            if logo_url:
                spec.setdefault("business", {})["logo_url"] = logo_url
            if generate_image is None or store_asset is None:
                return spec

            async def make_image(prompt):
                return await generate_image(credentials, prompt)

            async def keep_image(data_url, name):
                content_type, data = decode_data_url(data_url)
                extension = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[content_type]
                return await store_asset(f"{project['id']}/{name}-{uuid4().hex[:8]}.{extension}", data, content_type)

            return await fill_images(spec, make_image, keep_image)

        await supabase_request("studio_projects", method="PATCH", params={"id": f"eq.{project_id}"},
                               payload={"status": "building"})
        try:
            spec, files, attempts = await build_site(intake, complete, fill=fill)
        except BuildFailed as failed:
            await supabase_request("studio_projects", method="PATCH", params={"id": f"eq.{project_id}"},
                                   payload={"status": "draft"})
            raise HTTPException(422, "The site is not complete yet: " + " ".join(failed.problems)) from failed
        except Exception:
            await supabase_request("studio_projects", method="PATCH", params={"id": f"eq.{project_id}"},
                                   payload={"status": "draft"})
            raise
        await supabase_request("studio_projects", method="PATCH", params={"id": f"eq.{project_id}"},
                               payload={"status": "ready", "spec": spec})
        return {"status": "ready", "attempts": attempts,
                "pages": sorted(f for f in files if f.endswith(".html"))}

    @router.get("/projects/{project_id}/site/{filename}")
    async def site_file(project_id: str, filename: str, credentials=Security(bearer)):
        """Serve one page of a built site, rendered from its saved spec.

        The spec is the source of truth and the renderer is deterministic, so this is always what
        the latest build produced; nothing is copied anywhere that could fall out of step.
        """
        value = await require_studio(credentials)
        project = await load_project(project_id, value)
        spec = project.get("spec")
        if not spec:
            raise HTTPException(404, "This site has not been built yet.")
        try:
            files = render_site(spec)
        except ValueError as error:
            raise HTTPException(409, "This site needs building again.") from error
        body = files.get(filename)
        if body is None:
            raise HTTPException(404, "That page is not part of this site.")
        return Response(content=body, media_type=CONTENT_TYPES.get(
            filename.rsplit(".", 1)[-1], "text/plain; charset=utf-8"))

    @router.get("/projects")
    async def list_projects(credentials=Security(bearer)):
        value = await require_studio(credentials)
        rows = await supabase_request(
            "studio_projects",
            params={
                "organization_id": f"eq.{value['organization_id']}",
                "select": "id,name,status,created_at,updated_at",
                "order": "updated_at.desc",
            },
        )
        return {"projects": rows_of(rows)}

    @router.get("/projects/{project_id}")
    async def get_project(project_id: str, credentials=Security(bearer)):
        value = await require_studio(credentials)
        rows = rows_of(await supabase_request(
            "studio_projects",
            params={
                "id": f"eq.{project_id}",
                "organization_id": f"eq.{value['organization_id']}",
                "select": "*",
                "limit": "1",
            },
        ))
        if not rows:
            raise HTTPException(404, "Project not found.")
        return rows[0]

    return router
