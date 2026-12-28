"""Grafici Plotly. Ogni Paese ha sempre lo stesso colore, qualunque sia il filtro."""
from __future__ import annotations

import math

import pandas as pd
import plotly.graph_objects as go

from .analysis import change_unit
from .geo import geo_name

LIGHT = {"series": ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
         "surface": "#ffffff", "ink": "#191919", "muted": "#666666", "grid": "#e7e7e7", "axis": "#c2c2c2",
         "rest": "#b9b9b9"}
DARK = {"series": ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
        "surface": "#191919", "ink": "#efefef", "muted": "#9c9c9c", "grid": "#303030", "axis": "#474747",
        "rest": "#5c5c5c"}
CONFIG = {"displaylogo": False, "modeBarButtonsToRemove": ["select2d", "lasso2d", "autoScale2d"],
          "toImageButtonOptions": {"format": "png", "scale": 2, "filename": "openstats"}}


def _layout(fig: go.Figure, t: dict, unit: str, height: int, legend: bool) -> go.Figure:
    fig.update_layout(
        height=height, margin=dict(l=8, r=90 if legend else 24, t=44 if legend else 24, b=8),
        paper_bgcolor=t["surface"], plot_bgcolor=t["surface"], separators=",.",
        font=dict(family='system-ui, -apple-system, "Segoe UI", sans-serif', size=13, color=t["muted"]),
        hovermode="x unified", hoverlabel=dict(bgcolor=t["surface"], font_color=t["ink"]),
        showlegend=legend, legend=dict(orientation="h", y=1.02, yanchor="bottom", x=0),
        yaxis_title=unit, bargap=0.25,
    )
    fig.update_xaxes(showgrid=False, linecolor=t["axis"], automargin=True)
    fig.update_yaxes(gridcolor=t["grid"], zerolinecolor=t["axis"], automargin=True, separatethousands=True)
    return fig


def _year_axis(fig: go.Figure, years) -> None:
    """Solo anni interi, al massimo una dozzina di etichette."""
    span = int(max(years)) - int(min(years)) + 1 if len(years) else 1
    fig.update_xaxes(tickformat="d", dtick=max(1, math.ceil(span / 12)), tick0=int(max(years)) if len(years) else 0)


def lines(df: pd.DataFrame, t: dict, unit: str, decimals: int, order: list[str],
          marks: tuple = (), height=400) -> go.Figure:
    """Una linea per colonna; `order` fissa il colore di ogni territorio."""
    fig = go.Figure()
    many = len(df.columns) > 1
    x = pd.to_datetime(df.index) if len(df) and len(str(df.index[0])) == 7 else df.index.astype(int)
    for geo in df.columns:
        color = t["series"][order.index(geo) % len(t["series"])]
        fig.add_scatter(x=x, y=df[geo], name=geo_name(geo), mode="lines",
                        line=dict(color=color, width=3 if geo == "IT" else 2),
                        hovertemplate=f"%{{y:,.{decimals}f}}")
    if many:
        _end_labels(fig, df, x, t)
    for year in marks:
        if year in df.index and pd.notna(df.loc[year].iloc[0]):
            fig.add_scatter(x=[int(year)], y=[df.loc[year].iloc[0]], mode="markers+text", text=[year],
                            textposition="top center", textfont=dict(color=t["ink"]), showlegend=False,
                            hoverinfo="skip", cliponaxis=False,
                            marker=dict(size=11, color=t["series"][0], line=dict(color=t["surface"], width=2)))
    _layout(fig, t, unit, height, many)
    if len(x) and isinstance(x[0], pd.Timestamp):
        fig.update_xaxes(hoverformat="%m/%Y")
    else:
        _year_axis(fig, x)
    return fig


def _end_labels(fig, df, x, t) -> None:
    """Nome a fine linea, distanziando le etichette che si sovrapporrebbero."""
    last = {g: df[g].last_valid_index() for g in df.columns if df[g].notna().any()}
    if not last:
        return
    span = (df.max().max() - df.min().min()) or 1
    ends = sorted((df.loc[p, g], g) for g, p in last.items())
    previous = None
    for value, geo in ends:
        y = value if previous is None else max(value, previous + span * 0.075)
        previous = y
        fig.add_annotation(x=x[df.index.get_loc(last[geo])], y=y, text=geo_name(geo), showarrow=False,
                           xanchor="left", xshift=8, font=dict(color=t["ink"], size=12))


def changes(s: pd.Series, t: dict, ind) -> go.Figure:
    """Barre della variazione anno su anno."""
    decimals = 1 if ind.change == "percent" else ind.decimals
    fig = go.Figure(go.Bar(x=s.index.astype(int), y=s.values, marker_color=t["series"][0],
                           marker_cornerradius=4, hovertemplate=f"%{{y:+,.{decimals}f}}<extra></extra>"))
    _layout(fig, t, change_unit(ind).strip(), 280, False)
    _year_axis(fig, s.index.astype(int))
    return fig


def ranking(values: pd.Series, t: dict, unit: str, decimals: int, highlight="IT") -> go.Figure:
    """Barre orizzontali ordinate, con l'Italia in evidenza."""
    values = values.dropna().sort_values()
    fig = go.Figure(go.Bar(
        x=values.values, y=[geo_name(g) for g in values.index], orientation="h", marker_cornerradius=4,
        marker_color=[t["series"][0] if g == highlight else t["rest"] for g in values.index],
        text=values.values, texttemplate=f"%{{x:,.{decimals}f}}", textposition="outside", cliponaxis=False,
        textfont=dict(color=t["ink"]), hovertemplate=f"%{{y}}: %{{x:,.{decimals}f}}<extra></extra>"))
    _layout(fig, t, "", max(180, 26 * len(values) + 60), False)
    fig.update_layout(hovermode="closest", margin_r=60)
    fig.update_xaxes(showgrid=True, gridcolor=t["grid"], title=unit)
    fig.update_yaxes(showgrid=False)
    return fig
