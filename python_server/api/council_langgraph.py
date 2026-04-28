from __future__ import annotations

import asyncio
import importlib
import re
from operator import add
from typing import Annotated, Any, AsyncIterator

from typing_extensions import TypedDict

from .council import (
    AGENTS,
    _densify_route,
    _extract_route,
    _sse,
    _strip_blocks,
    _turn,
    _turn_with_tools,
)
from .data_tools import build_data_brief
from .openrouter import create_assistant, create_thread


class CouncilGraphState(TypedDict, total=False):
    neighbourhoods: list[str]
    stations: list[str]
    line_type: str | None
    extra_context: str | None
    existing_lines: list[dict]

    data_brief: str
    stops: list[dict]
    neighbourhood_centroids: dict[str, tuple[float, float]]
    brief: str

    sessions: dict[str, str]

    full_a: str
    full_b: str
    full_n: str
    full_pr: str
    full_reb: str
    full_com: str

    route_a: dict | None
    route_b: dict | None
    route_reb: dict | None
    route_final: dict | None
    event_queue: asyncio.Queue[str] | None

    events: Annotated[list[str], add]


async def _append_event(state: CouncilGraphState, events: list[str], sse_chunk: str) -> None:
    events.append(sse_chunk)
    queue = state.get("event_queue")
    if queue is not None:
        await queue.put(sse_chunk)


async def _append_payload(state: CouncilGraphState, events: list[str], payload: dict[str, Any]) -> None:
    await _append_event(state, events, _sse(payload))


def _agent(agent_key: str) -> dict:
    return next(a for a in AGENTS if a["key"] == agent_key)


async def _run_agent_turn(
    state: CouncilGraphState,
    *,
    agent_key: str,
    prompt: str,
    use_tools: bool,
) -> tuple[str, list[str]]:
    events: list[str] = []
    full_text = ""

    sessions = state.get("sessions") or {}
    thread_id = sessions.get(agent_key)
    if not thread_id:
        await _append_payload(state, events, {"type": "status", "text": f"Missing session for {agent_key}"})
        return "", events

    agent = _agent(agent_key)
    iterator = _turn_with_tools(agent, thread_id, prompt) if use_tools else _turn(agent, thread_id, prompt)
    async for sse_chunk, full_text in iterator:
        await _append_event(state, events, sse_chunk)

    return full_text, events


def _build_brief(state: CouncilGraphState) -> str:
    neighbourhoods = state.get("neighbourhoods", [])
    stations = state.get("stations", [])
    line_type = state.get("line_type")
    extra_context = state.get("extra_context")
    existing_lines = state.get("existing_lines") or []
    data_brief = state.get("data_brief", "No transit data available.")
    neighbourhood_centroids = state.get("neighbourhood_centroids") or {}

    type_str = (
        f"REQUIRED MODE: {line_type}. "
        if line_type
        else 'REQUIRED MODE: subway. All routes must use type "subway". '
    )

    if neighbourhood_centroids:
        geo_lines = "\n".join(
            f"  - {name}: lon {lon:.4f}, lat {lat:.4f}"
            for name, (lon, lat) in neighbourhood_centroids.items()
        )
        geo_constraint = (
            "\n\n## MANDATORY GEOGRAPHIC TARGETS\n"
            "The route MUST pass through or directly serve each of these locations. "
            "Place at least one stop within 500 m of each centroid coordinate:\n"
            f"{geo_lines}"
        )
    else:
        geo_constraint = ""

    brief = (
        "# Planning Brief\n"
        f"Serve: {', '.join(neighbourhoods) or 'Bangalore'}. "
        f"Connect: {', '.join(stations) or 'None specified'}. "
        f"{type_str}"
        f"{geo_constraint}\n\n"
        f"## Stop demand data\n{data_brief}"
    )

    if existing_lines:
        by_route: dict[str, list[str]] = {}
        for stop in existing_lines:
            by_route.setdefault(stop["route"], []).append(
                f"{stop['name']} ({stop['coords'][0]:.4f}, {stop['coords'][1]:.4f})"
            )
        lines_text = "\n".join(
            f"  {route}: {', '.join(route_stops)}"
            for route, route_stops in by_route.items()
        )
        brief += (
            "\n\n## Existing transit lines & stops (coords shown for transfer detection)\n"
            f"{lines_text}\n"
            "\nMANDATORY TRANSFER RULE: Go through EVERY existing stop listed above one by one. "
            "If any existing stop's coordinates place it within ~400 m of your route corridor, "
            "you MUST include a stop named '<ExistingStation> Transfer' at that exact location. "
            "400 m ≈ 0.004 degrees of latitude or longitude. "
            "Missing an obvious transfer is a critical planning error."
        )

    if extra_context:
        brief += f"\n\nExtra context: {extra_context}"

    return brief


def _axes_from_route(route_a: dict | None) -> tuple[str, str]:
    if route_a and len(route_a.get("stops", [])) >= 2:
        a_stops = route_a["stops"]
        lon_span = abs(a_stops[-1]["coords"][0] - a_stops[0]["coords"][0])
        lat_span = abs(a_stops[-1]["coords"][1] - a_stops[0]["coords"][1])
        if lon_span > lat_span:
            return (
                "East-West",
                "North-South (your route must run roughly perpendicular, changing latitude far more than longitude)",
            )
        return (
            "North-South",
            "East-West (your route must run roughly perpendicular, changing longitude far more than latitude)",
        )

    return "unknown", "the opposite axis - choose the direction Alex did NOT take"


async def _build_data_node(state: CouncilGraphState) -> dict:
    events: list[str] = []
    await _append_payload(state, events, {"type": "status", "text": "Fetching transit data..."})
    try:
        data_brief, stops, neighbourhood_centroids = await build_data_brief(
            state.get("neighbourhoods", []),
            state.get("stations", []),
        )
    except Exception as exc:
        data_brief = "No transit data available."
        stops = []
        neighbourhood_centroids = {}
        await _append_payload(
            state,
            events,
            {
                "type": "status",
                "text": f"Data fetch failed: {exc}. Continuing without transit data.",
            },
        )

    await _append_payload(state, events, {"type": "status", "text": f"{len(stops)} stops found. Assembling council..."})
    brief = _build_brief({**state, "data_brief": data_brief, "neighbourhood_centroids": neighbourhood_centroids})

    return {
        "data_brief": data_brief,
        "stops": stops,
        "neighbourhood_centroids": neighbourhood_centroids,
        "brief": brief,
        "events": events,
    }


async def _setup_sessions_node(state: CouncilGraphState) -> dict:
    events: list[str] = []

    async def _make_session(ag: dict) -> tuple[str, str]:
        assistant_id = await create_assistant(ag["name"], ag["system"])
        thread_id = await create_thread(assistant_id)
        return ag["key"], thread_id

    try:
        results = await asyncio.gather(*[_make_session(ag) for ag in AGENTS])
        sessions = dict(results)
        await _append_payload(state, events, {"type": "status", "text": "Council ready - deliberation begins."})
    except Exception as exc:
        sessions = {}
        await _append_payload(state, events, {"type": "status", "text": f"Council setup failed: {exc}"})

    return {"sessions": sessions, "events": events}


async def _planner_a_node(state: CouncilGraphState) -> dict:
    prompt = (
        state.get("brief", "")
        + "\n\nPropose 6-20 stations. Use your spatial tools to find real stops near the MANDATORY GEOGRAPHIC TARGETS. "
        "Call search_stops_near_point around each target centroid, then snap_to_nearest_stop for each final stop. "
        "Name each station by nearest intersection, one sentence justification each. Output route block with real coordinates from tool results."
    )
    full_a, events = await _run_agent_turn(state, agent_key="planner_a", prompt=prompt, use_tools=True)
    route_a = _extract_route(full_a)
    if route_a:
        await _append_payload(state, events, {"type": "route_update", "route": route_a, "round": 1})

    return {"full_a": full_a, "route_a": route_a, "events": events}


async def _planner_b_node(state: CouncilGraphState) -> dict:
    route_a = state.get("route_a")
    alex_axis, jordan_axis = _axes_from_route(route_a)
    alex_prose = _strip_blocks(state.get("full_a", ""))

    prompt = (
        state.get("brief", "")
        + f"\n\n## Alex's Analysis (prose only - do NOT copy Alex's stops or corridors)\n{alex_prose}\n\n"
        + f"Alex's route runs {alex_axis}. YOUR route MUST run {jordan_axis}. "
        + "Pick termini that Alex did NOT use - opposite ends of the city on your axis. "
        + "Use your spatial tools to discover real stops along your chosen corridor. "
        + "Do not reuse any of Alex's station names or coordinates. "
        + "Output YOUR route block with real coordinates from tool results."
    )

    full_b, events = await _run_agent_turn(state, agent_key="planner_b", prompt=prompt, use_tools=True)
    route_b = _extract_route(full_b)
    if route_b:
        await _append_payload(state, events, {"type": "route_update", "route": route_b, "round": 2})

    return {"full_b": full_b, "route_b": route_b, "events": events}


async def _nimby_node(state: CouncilGraphState) -> dict:
    route_a = state.get("route_a") or {}
    route_b = state.get("route_b") or {}
    alex_axis, jordan_axis = _axes_from_route(state.get("route_a"))
    alex_stops = [s["name"] for s in route_a.get("stops", [])]
    jordan_stops = [s["name"] for s in route_b.get("stops", [])]
    neighbourhoods = state.get("neighbourhoods", [])

    prompt = (
        "Two competing subway proposals are on the table:\n"
        f"**Alex's route** ({alex_axis} corridor): {', '.join(alex_stops) or '(none)'}\n"
        f"**Jordan's route** ({jordan_axis.split('(')[0].strip()} corridor): {', '.join(jordan_stops) or '(none)'}\n"
        f"Affected neighbourhoods: {', '.join(neighbourhoods) or 'Bengaluru'}.\n\n"
        "Use your format exactly. Pick 3 disruptive stations (one from each proposal, one shared if possible). "
        "One bullet per station. End with your quote block."
    )

    full_n, events = await _run_agent_turn(state, agent_key="nimby", prompt=prompt, use_tools=False)
    return {"full_n": full_n, "events": events}


async def _pr_node(state: CouncilGraphState) -> dict:
    alex_axis, jordan_axis = _axes_from_route(state.get("route_a"))
    alex_summary = _strip_blocks(state.get("full_a", ""))[:500]
    jordan_summary = _strip_blocks(state.get("full_b", ""))[:500]

    prompt = (
        "Two proposals:\n"
        f"**Alex ({alex_axis}):** {alex_summary}...\n\n"
        f"**Jordan ({jordan_axis.split('(')[0].strip()}):** {jordan_summary}...\n\n"
        "Score 3 SPECIFIC stations from DIFFERENT proposals (not all from the same route) on "
        "Displacement/Noise/Gentrification/EnvJustice. "
        "Give each proposal its own PR assessment. Overall PR score /40. Highest-impact swap recommendation."
    )

    full_pr, events = await _run_agent_turn(state, agent_key="pr", prompt=prompt, use_tools=False)
    return {"full_pr": full_pr, "events": events}


async def _rebuttal_node(state: CouncilGraphState) -> dict:
    prompt = (
        state.get("brief", "")
        + f"\n\n**Alex:** {state.get('full_a', '')}\n"
        + f"**Jordan:** {state.get('full_b', '')}\n"
        + f"**Margaret:** {state.get('full_n', '')}\n"
        + f"**Devon:** {state.get('full_pr', '')}\n\n"
        + "Issue joint rebuttal. Defend or replace the 1-2 most contested stations. "
        + "Use spatial tools to verify any replacement stop coordinates. "
        + "The final route MUST still pass through the MANDATORY GEOGRAPHIC TARGETS in the brief. "
        + "Output compromise route block with real coordinates."
    )

    full_reb, events = await _run_agent_turn(state, agent_key="rebuttal", prompt=prompt, use_tools=True)
    route_reb = _extract_route(full_reb)
    if route_reb:
        await _append_payload(state, events, {"type": "route_update", "route": route_reb, "round": 5})

    return {"full_reb": full_reb, "route_reb": route_reb, "events": events}


async def _commission_node(state: CouncilGraphState) -> dict:
    prompt = (
        state.get("brief", "")
        + f"\n\n**Alex:** {state.get('full_a', '')}\n"
        + f"**Jordan:** {state.get('full_b', '')}\n"
        + f"**Margaret:** {state.get('full_n', '')}\n"
        + f"**Devon:** {state.get('full_pr', '')}\n"
        + f"**Rebuttal:** {state.get('full_reb', '')}\n\n"
        + "Rule on each contested station. Commit to mitigations. Revised PR score. "
        + "The final route MUST pass through the MANDATORY GEOGRAPHIC TARGETS in the brief. "
        + "Output final route block."
    )

    full_com, events = await _run_agent_turn(state, agent_key="commission", prompt=prompt, use_tools=False)
    return {"full_com": full_com, "events": events}


async def _finalize_node(state: CouncilGraphState) -> dict:
    events: list[str] = []

    route_final = (
        _extract_route(state.get("full_com", ""))
        or state.get("route_reb")
        or state.get("route_b")
        or state.get("route_a")
    )

    if route_final:
        try:
            route_final = await _densify_route(route_final)
        except Exception:
            pass

        pr_score: int | None = None
        for src in (state.get("full_com", ""), state.get("full_pr", "")):
            m = re.search(r"(?:PR Nightmare Score|score)[^\d]*(\d+)\s*/\s*40", src, re.IGNORECASE)
            if m:
                pr_score = int(m.group(1))
                break

        payload: dict[str, Any] = {"type": "route_final", "route": route_final}
        if pr_score is not None:
            payload["pr_score"] = pr_score
        await _append_payload(state, events, payload)

    await _append_payload(state, events, {"type": "done"})
    return {"route_final": route_final, "events": events}


def _build_graph():
    graph_module = importlib.import_module("langgraph.graph")
    START = graph_module.START
    END = graph_module.END
    StateGraph = graph_module.StateGraph

    graph = StateGraph(CouncilGraphState)

    graph.add_node("build_data", _build_data_node)
    graph.add_node("setup_sessions", _setup_sessions_node)
    graph.add_node("planner_a", _planner_a_node)
    graph.add_node("planner_b", _planner_b_node)
    graph.add_node("nimby", _nimby_node)
    graph.add_node("pr", _pr_node)
    graph.add_node("rebuttal", _rebuttal_node)
    graph.add_node("commission", _commission_node)
    graph.add_node("finalize", _finalize_node)

    graph.add_edge(START, "build_data")
    graph.add_edge("build_data", "setup_sessions")
    graph.add_edge("setup_sessions", "planner_a")
    graph.add_edge("planner_a", "planner_b")

    # Fan-out for parallel critique stage, then join into rebuttal.
    graph.add_edge("planner_b", "nimby")
    graph.add_edge("planner_b", "pr")
    graph.add_edge("nimby", "rebuttal")
    graph.add_edge("pr", "rebuttal")

    graph.add_edge("rebuttal", "commission")
    graph.add_edge("commission", "finalize")
    graph.add_edge("finalize", END)

    return graph.compile()


_COUNCIL_GRAPH = None


async def run_council_langgraph(
    neighbourhoods: list[str],
    stations: list[str],
    line_type: str | None,
    extra_context: str | None,
    existing_lines: list[dict] | None = None,
) -> AsyncIterator[str]:
    global _COUNCIL_GRAPH

    if _COUNCIL_GRAPH is None:
        _COUNCIL_GRAPH = _build_graph()

    initial_state: CouncilGraphState = {
        "neighbourhoods": neighbourhoods,
        "stations": stations,
        "line_type": line_type,
        "extra_context": extra_context,
        "existing_lines": existing_lines or [],
        "event_queue": asyncio.Queue(),
        "events": [],
    }
    queue = initial_state["event_queue"]

    async def _run_graph() -> None:
        try:
            async for _ in _COUNCIL_GRAPH.astream(initial_state, stream_mode="values"):
                pass
        except Exception as exc:
            if queue is not None:
                await queue.put(_sse({"type": "status", "text": f"Council error: {exc}"}))
                await queue.put(_sse({"type": "done"}))
        finally:
            if queue is not None:
                await queue.put("")

    graph_task = asyncio.create_task(_run_graph())

    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=8.0)
            except TimeoutError:
                yield _sse({"type": "status", "text": "Council deliberation in progress..."})
                continue

            if item == "":
                break
            yield item
    finally:
        await graph_task
