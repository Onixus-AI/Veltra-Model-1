"""Website studio endpoints. Every route checks the person's session and studio plan first."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Security

from studio_build import BuildFailed, build_site, validate_intake
from studio_core import studio_entitled


def create_router(get_principal, bearer, supabase_request, complete_chat):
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

    @router.post("/projects/{project_id}/build")
    async def build_project(project_id: str, credentials=Security(bearer)):
        value = await require_studio(credentials)
        rows = rows_of(await supabase_request(
            "studio_projects",
            params={"id": f"eq.{project_id}", "organization_id": f"eq.{value['organization_id']}", "select": "*", "limit": "1"},
        ))
        if not rows:
            raise HTTPException(404, "Project not found.")
        project = rows[0]
        if project.get("status") == "building":
            raise HTTPException(409, "This site is already being built.")
        try:
            intake = validate_intake(project.get("brief"))
        except ValueError as error:
            raise HTTPException(422, str(error)) from error

        async def complete(messages):
            return await complete_chat(credentials, messages)

        await supabase_request("studio_projects", method="PATCH", params={"id": f"eq.{project_id}"},
                               payload={"status": "building"})
        try:
            spec, files, attempts = await build_site(intake, complete)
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
        return {"status": "ready", "attempts": attempts, "pages": sorted(f for f in files if f.endswith(".html"))}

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
