import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Paper,
  Typography
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import FullscreenIcon from "@material-ui/icons/Fullscreen";
import FullscreenExitIcon from "@material-ui/icons/FullscreenExit";
import PauseIcon from "@material-ui/icons/Pause";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import RefreshIcon from "@material-ui/icons/Refresh";
import WifiIcon from "@material-ui/icons/Wifi";
import WifiOffIcon from "@material-ui/icons/WifiOff";
import PeopleIcon from "@material-ui/icons/People";
import QueueIcon from "@material-ui/icons/Queue";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import ConfirmationNumberIcon from "@material-ui/icons/ConfirmationNumber";

import { AuthContext } from "../../context/Auth/AuthContext";
import { SocketContext } from "../../context/Socket/SocketContext";
import api from "../../services/api";

const SLIDE_INTERVAL = 15000;
const TICKETS_PER_PAGE = 4;

const useStyles = makeStyles(() => ({
  root: {
    minHeight: "100vh",
    background: "#07111f",
    color: "#f8fafc",
    padding: 24,
    boxSizing: "border-box",
    fontFamily: "Roboto, Arial, sans-serif"
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 20
  },
  title: {
    fontSize: "clamp(1.4rem, 2.4vw, 2.4rem)",
    fontWeight: 800,
    letterSpacing: "-0.03em"
  },
  subtitle: {
    color: "#94a3b8",
    fontSize: "clamp(.75rem, 1vw, 1rem)",
    marginTop: 4
  },
  actions: { display: "flex", alignItems: "center", gap: 8 },
  action: { color: "#e2e8f0", borderColor: "#334155", minWidth: 42 },
  status: {
    background: "#0f1d31",
    border: "1px solid #1e3655",
    color: "#cbd5e1"
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(330px, 34%)",
    gap: 20,
    minHeight: "calc(100vh - 110px)",
    "@media (max-width: 900px)": { gridTemplateColumns: "1fr" }
  },
  main: { minWidth: 0, display: "flex", flexDirection: "column" },
  slide: {
    flex: 1,
    padding: "clamp(20px, 3vw, 42px)",
    background: "linear-gradient(135deg, #10233b 0%, #0c1729 100%)",
    border: "1px solid #203957",
    borderRadius: 18,
    minHeight: 470
  },
  slideTitle: {
    fontSize: "clamp(1.3rem, 2.4vw, 2.4rem)",
    fontWeight: 800,
    color: "#ffffff",
    marginBottom: 8
  },
  slideHint: {
    color: "#94a3b8",
    fontSize: "clamp(.8rem, 1.1vw, 1.05rem)",
    marginBottom: 28
  },
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: 16
  },
  metric: {
    padding: 22,
    borderRadius: 14,
    background: "rgba(15, 31, 52, .9)",
    border: "1px solid #284462",
    minHeight: 130
  },
  metricLabel: {
    color: "#9fb2c8",
    fontSize: "clamp(.8rem, 1vw, 1rem)",
    marginTop: 12
  },
  metricValue: {
    fontSize: "clamp(2rem, 4vw, 4rem)",
    fontWeight: 800,
    color: "#ffffff",
    lineHeight: 1
  },
  metricIcon: { color: "#5eead4", fontSize: 32 },
  list: { marginTop: 18 },
  listRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "15px 0",
    borderBottom: "1px solid #203957"
  },
  listName: {
    fontSize: "clamp(.9rem, 1.3vw, 1.2rem)",
    fontWeight: 600,
    color: "#ffffff",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap"
  },
  listValue: { color: "#5eead4", fontSize: "1.2rem", fontWeight: 800 },
  dots: { display: "flex", justifyContent: "center", gap: 8, marginTop: 18 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: "50%",
    background: "#36516d",
    cursor: "pointer"
  },
  activeDot: { background: "#5eead4", width: 24, borderRadius: 8 },
  side: {
    padding: 20,
    background: "#0d1b2d",
    border: "1px solid #203957",
    borderRadius: 18,
    display: "flex",
    flexDirection: "column",
    minHeight: 0
  },
  sideHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12
  },
  sideTitle: {
    fontSize: "clamp(1.05rem, 1.5vw, 1.45rem)",
    fontWeight: 800,
    color: "#ffffff"
  },
  count: { background: "#123e46", color: "#8ff5df", fontWeight: 800 },
  ticketList: {
    overflow: "hidden",
    flex: 1,
    minHeight: 0
  },
  ticket: { padding: "15px 0", borderBottom: "1px solid #203957" },
  ticketName: {
    fontSize: "clamp(.9rem, 1.15vw, 1.1rem)",
    fontWeight: 700,
    color: "#f8fafc"
  },
  ticketMeta: {
    color: "#91a6bd",
    fontSize: ".78rem",
    marginTop: 5,
    lineHeight: 1.45
  },
  empty: { color: "#94a3b8", textAlign: "center", padding: 30 },
  footer: {
    color: "#64748b",
    fontSize: ".75rem",
    marginTop: 12,
    display: "flex",
    justifyContent: "space-between",
    gap: 12
  }
}));

const formatTime = value =>
  value
    ? new Date(value).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      })
    : "-";
const formatDateTime = value =>
  value
    ? new Date(value).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short"
      })
    : "-";

function StatCard({ icon, label, value, classes }) {
  return (
    <Paper className={classes.metric} elevation={0}>
      <div className={classes.metricIcon}>{icon}</div>
      <div className={classes.metricValue}>{value}</div>
      <div className={classes.metricLabel}>{label}</div>
    </Paper>
  );
}

function getSummaryItems(summary) {
  const tickets = Array.isArray(summary?.ticketsStatusSummary)
    ? summary.ticketsStatusSummary
    : [];
  const queues = {};
  tickets.forEach(item => {
    const name =
      item.queue?.name ||
      (item.status === "pending" ? "Aguardando" : "Sem fila");
    queues[name] = (queues[name] || 0) + Number(item.count || 0);
  });
  return Object.entries(queues).sort((a, b) => b[1] - a[1]);
}

export default function SuperadminLedDashboard() {
  const classes = useStyles();
  const { user, currentUser } = useContext(AuthContext);
  const socketManager = useContext(SocketContext);
  const authenticatedUser = currentUser || user;
  const [summary, setSummary] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [connections, setConnections] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [loading, setLoading] = useState(true);
  const [socketIssue, setSocketIssue] = useState(false);
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [clock, setClock] = useState(new Date());
  const [ticketPage, setTicketPage] = useState(0);

  const loadData = useCallback(async () => {
    if (!authenticatedUser?.super) return;
    try {
      const [statusResponse, ticketsResponse, connectionsResponse] =
        await Promise.all([
          api.get("/dashboard/status"),
          api.get("/dashboard/active-tickets"),
          api.get("/dashboard/active-whatsapps")
        ]);
      setSummary(statusResponse.data || {});
      setTickets(
        Array.isArray(ticketsResponse.data) ? ticketsResponse.data : []
      );
      setConnections(
        Array.isArray(connectionsResponse.data) ? connectionsResponse.data : []
      );
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [authenticatedUser?.super]);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 30000);
    return () => clearInterval(timer);
  }, [loadData]);
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (paused) return undefined;
    const timer = setInterval(
      () => setSlide(value => (value + 1) % 3),
      SLIDE_INTERVAL
    );
    return () => clearInterval(timer);
  }, [paused]);
  useEffect(() => {
    if (!authenticatedUser?.super) return undefined;
    const socket = socketManager.GetSocket();
    const refreshTickets = () => loadData();
    const refreshWhatsapp = () => loadData();
    socket.on("superadmin-active-ticket", refreshTickets);
    socket.on("superadmin-whatsapp", refreshWhatsapp);
    const unsubscribeIssue =
      socketManager.subscribeWsConnectionIssue?.(setSocketIssue);
    return () => {
      socket.off("superadmin-active-ticket", refreshTickets);
      socket.off("superadmin-whatsapp", refreshWhatsapp);
      if (typeof unsubscribeIssue === "function") unsubscribeIssue();
    };
  }, [authenticatedUser?.super, loadData, socketManager]);

  const statusTickets = useMemo(
    () =>
      Array.isArray(summary?.ticketsStatusSummary)
        ? summary.ticketsStatusSummary
        : [],
    [summary]
  );
  const usersStatus = useMemo(
    () =>
      Array.isArray(summary?.usersStatusSummary)
        ? summary.usersStatusSummary
        : [],
    [summary]
  );
  const openTickets = statusTickets
    .filter(item => item.status === "open")
    .reduce((total, item) => total + Number(item.count || 0), 0);
  const pendingTickets = statusTickets
    .filter(item => item.status === "pending")
    .reduce((total, item) => total + Number(item.count || 0), 0);
  const connected = connections.filter(
    item => item.status === "CONNECTED"
  ).length;
  const queueItems = getSummaryItems(summary);
  const onlineUsers = usersStatus.filter(
    item => item.online === true || item.online === "true"
  ).length;
  const ticketPageCount = Math.max(
    Math.ceil(tickets.length / TICKETS_PER_PAGE),
    1
  );
  const visibleTickets = tickets.slice(
    ticketPage * TICKETS_PER_PAGE,
    ticketPage * TICKETS_PER_PAGE + TICKETS_PER_PAGE
  );

  useEffect(() => {
    setTicketPage(currentPage =>
      Math.min(currentPage, Math.max(ticketPageCount - 1, 0))
    );
  }, [ticketPageCount]);

  useEffect(() => {
    if (paused || ticketPageCount <= 1) return undefined;
    const timer = setInterval(
      () => setTicketPage(page => (page + 1) % ticketPageCount),
      10000
    );
    return () => clearInterval(timer);
  }, [paused, ticketPageCount]);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      setFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setFullscreen(false);
    }
  };

  if (!authenticatedUser?.super) {
    return (
      <Box className={classes.root}>
        <Typography variant="h5">
          Você não tem permissão para acessar este painel.
        </Typography>
      </Box>
    );
  }

  const slideContent = [
    <React.Fragment key="overview">
      <Typography className={classes.slideTitle}>
        Visão geral operacional
      </Typography>
      <Typography className={classes.slideHint}>
        Indicadores consolidados de todas as secretarias.
      </Typography>
      <div className={classes.cards}>
        <StatCard
          classes={classes}
          icon={<ConfirmationNumberIcon />}
          label="Atendimentos abertos"
          value={openTickets}
        />
        <StatCard
          classes={classes}
          icon={<QueueIcon />}
          label="Aguardando atendimento"
          value={pendingTickets}
        />
        <StatCard
          classes={classes}
          icon={<PeopleIcon />}
          label="Atendentes online"
          value={onlineUsers}
        />
        <StatCard
          classes={classes}
          icon={<WhatsAppIcon />}
          label="Conexões ativas"
          value={connected}
        />
      </div>
      <div className={classes.list}>
        {queueItems.slice(0, 5).map(([name, value]) => (
          <div className={classes.listRow} key={name}>
            <span className={classes.listName}>{name}</span>
            <span className={classes.listValue}>{value}</span>
          </div>
        ))}
      </div>
    </React.Fragment>,
    <React.Fragment key="queues">
      <Typography className={classes.slideTitle}>
        Distribuição dos atendimentos
      </Typography>
      <Typography className={classes.slideHint}>
        Volume atual agrupado por fila e situação.
      </Typography>
      <div className={classes.list}>
        {statusTickets.length ? (
          statusTickets
            .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
            .slice(0, 12)
            .map((item, index) => (
              <div
                className={classes.listRow}
                key={`${item.status}-${item.queueId}-${index}`}
              >
                <span className={classes.listName}>
                  {item.queue?.name || "Sem fila"} ·{" "}
                  {item.status === "pending" ? "Aguardando" : "Em atendimento"}
                </span>
                <span className={classes.listValue}>{item.count || 0}</span>
              </div>
            ))
        ) : (
          <Typography className={classes.empty}>
            Nenhum atendimento aguardando ou em atendimento.
          </Typography>
        )}
      </div>
    </React.Fragment>,
    <React.Fragment key="connections">
      <Typography className={classes.slideTitle}>Saúde das conexões</Typography>
      <Typography className={classes.slideHint}>
        Status das conexões WhatsApp por secretaria.
      </Typography>
      <div className={classes.cards}>
        <StatCard
          classes={classes}
          icon={<WifiIcon />}
          label="Conectadas"
          value={connected}
        />
        <StatCard
          classes={classes}
          icon={<WifiOffIcon />}
          label="Fora do ar"
          value={Math.max(connections.length - connected, 0)}
        />
        <StatCard
          classes={classes}
          icon={<WhatsAppIcon />}
          label="Total de conexões"
          value={connections.length}
        />
      </div>
      <div className={classes.list}>
        {connections.slice(0, 10).map(connection => (
          <div className={classes.listRow} key={connection.id}>
            <span className={classes.listName}>
              {connection.company?.name || "Secretaria"} · {connection.name}
            </span>
            <Chip
              size="small"
              label={
                connection.status === "CONNECTED"
                  ? "Ativa"
                  : connection.status || "Inativa"
              }
              color={connection.status === "CONNECTED" ? "primary" : "default"}
            />
          </div>
        ))}
      </div>
    </React.Fragment>
  ][slide];

  return (
    <div className={classes.root}>
      <div className={classes.toolbar}>
        <div>
          <Typography className={classes.title}>
            Painel operacional · Visão geral
          </Typography>
          <Typography className={classes.subtitle}>
            {clock.toLocaleDateString("pt-BR", {
              weekday: "long",
              day: "2-digit",
              month: "long"
            })}{" "}
            · {formatTime(clock)}
          </Typography>
        </div>
        <div className={classes.actions}>
          <Chip
            className={classes.status}
            icon={socketIssue ? <WifiOffIcon /> : <WifiIcon />}
            label={socketIssue ? "Reconectando" : "Tempo real ativo"}
          />
          <Button
            className={classes.action}
            variant="outlined"
            onClick={() => loadData()}
            startIcon={<RefreshIcon />}
          >
            Atualizar
          </Button>
          <IconButton
            className={classes.action}
            onClick={() => setPaused(value => !value)}
            title={paused ? "Retomar slides" : "Pausar slides"}
          >
            {paused ? <PlayArrowIcon /> : <PauseIcon />}
          </IconButton>
          <IconButton
            className={classes.action}
            onClick={toggleFullscreen}
            title="Tela cheia"
          >
            {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
          </IconButton>
        </div>
      </div>
      <div className={classes.layout}>
        <main className={classes.main}>
          <Paper className={classes.slide} elevation={0}>
            {loading ? <CircularProgress /> : slideContent}
          </Paper>
          <div className={classes.dots}>
            {[0, 1, 2].map(index => (
              <span
                key={index}
                className={`${classes.dot} ${index === slide ? classes.activeDot : ""}`}
                onClick={() => setSlide(index)}
                role="button"
                tabIndex={0}
              />
            ))}
          </div>
        </main>
        <Paper className={classes.side} elevation={0}>
          <div className={classes.sideHeader}>
            <Typography className={classes.sideTitle}>
              Atendimentos em andamento
            </Typography>
            <Chip
              className={classes.count}
              size="small"
              label={tickets.length}
            />
          </div>
          <Divider style={{ background: "#203957" }} />
          <div className={classes.ticketList}>
            {tickets.length ? (
              visibleTickets.map(ticket => (
                <div className={classes.ticket} key={ticket.id}>
                  <Typography className={classes.ticketName}>
                    {ticket.contact?.name ||
                      ticket.contact?.number ||
                      `Atendimento #${ticket.id}`}
                  </Typography>
                  <Typography className={classes.ticketMeta}>
                    {ticket.user?.name || "Atendente não identificado"}
                    <br />
                    {ticket.company?.name ||
                      "Secretaria não identificada"} ·{" "}
                    {ticket.queue?.name || "Sem fila"}
                    <br />
                    Atualizado às {formatTime(ticket.updatedAt)}
                  </Typography>
                </div>
              ))
            ) : (
              <Typography className={classes.empty}>
                Nenhum atendimento em andamento.
              </Typography>
            )}
          </div>
          <div className={classes.footer}>
            <span>Atualizado: {formatDateTime(lastUpdated)}</span>
            <span>
              {ticketPageCount > 1
                ? `Página ${ticketPage + 1}/${ticketPageCount}`
                : paused
                  ? "Slides pausados"
                  : "Tempo real"}
            </span>
          </div>
        </Paper>
      </div>
    </div>
  );
}
