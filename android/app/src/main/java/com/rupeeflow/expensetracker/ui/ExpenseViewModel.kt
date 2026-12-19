package com.rupeeflow.expensetracker.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.rupeeflow.expensetracker.data.ExpenseCategory
import com.rupeeflow.expensetracker.data.ExpenseDao
import com.rupeeflow.expensetracker.data.ExpenseEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters

enum class PeriodTab(val label: String) { Today("Today"), Week("Week"), Month("Month"), Year("Year") }

data class BarDatum(val label: String, val amount: Double)

data class CategoryBreakdownItem(
    val category: ExpenseCategory,
    val total: Double,
    val percent: Float
)

data class ExpenseUiState(
    val period: PeriodTab = PeriodTab.Month,
    val offset: Int = 0,
    val periodLabel: String = "",
    val totalAmount: Double = 0.0,
    val expenseCount: Int = 0,
    val dailyAverage: Double = 0.0,
    val percentChange: Double? = null,
    val chartBars: List<BarDatum> = emptyList(),
    val categoryBreakdown: List<CategoryBreakdownItem> = emptyList(),
    val groupedExpenses: Map<LocalDate, List<ExpenseEntity>> = emptyMap(),
    val allExpenses: List<ExpenseEntity> = emptyList(),
    val darkMode: Boolean = false
)

class ExpenseViewModel(private val dao: ExpenseDao) : ViewModel() {
    private val _period = MutableStateFlow(PeriodTab.Month)
    private val _offset = MutableStateFlow(0)
    private val _darkMode = MutableStateFlow(false)

    val uiState: StateFlow<ExpenseUiState> = combine(
        dao.observeAll(),
        _period,
        _offset,
        _darkMode
    ) { all, period, offset, dark ->
        buildState(all, period, offset, dark)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ExpenseUiState())

    fun selectPeriod(period: PeriodTab) {
        _period.value = period
        _offset.value = 0
    }

    fun shiftPeriod(delta: Int) {
        _offset.value += delta
    }

    fun toggleDarkMode(enabled: Boolean) {
        _darkMode.value = enabled
    }

    fun saveExpense(expense: ExpenseEntity) {
        viewModelScope.launch {
            if (expense.id == 0L) dao.insert(expense) else dao.update(expense)
        }
    }

    fun deleteExpense(expense: ExpenseEntity) {
        viewModelScope.launch { dao.delete(expense) }
    }

    fun restoreExpense(expense: ExpenseEntity) {
        viewModelScope.launch { dao.insert(expense.copy(id = 0)) }
    }

    fun importExpenses(items: List<ExpenseEntity>) {
        viewModelScope.launch { dao.insertAll(items) }
    }

    private fun buildState(
        all: List<ExpenseEntity>,
        period: PeriodTab,
        offset: Int,
        dark: Boolean
    ): ExpenseUiState {
        val today = LocalDate.now()
        val (start, end, prevStart, prevEnd, label) = computeRange(today, period, offset)

        val current = all.filter { it.localDate in start..end }
        val previous = all.filter { it.localDate in prevStart..prevEnd }

        val total = current.sumOf { it.amount }
        val prevTotal = previous.sumOf { it.amount }
        val days = (end.toEpochDay() - start.toEpochDay() + 1).coerceAtLeast(1)
        val pctChange = if (prevTotal > 0.0) ((total - prevTotal) / prevTotal) * 100.0 else null

        val breakdown = current.groupBy { it.categoryEnum }
            .map { (cat, list) ->
                val sum = list.sumOf { it.amount }
                CategoryBreakdownItem(cat, sum, if (total > 0) (sum / total).toFloat() else 0f)
            }
            .sortedByDescending { it.total }

        val bars = when (period) {
            PeriodTab.Today -> breakdown.map { BarDatum(it.category.label.take(3), it.total) }
            PeriodTab.Week -> (0..6).map { i ->
                val d = start.plusDays(i.toLong())
                BarDatum(d.dayOfWeek.name.take(3), current.filter { it.localDate == d }.sumOf { it.amount })
            }
            PeriodTab.Month -> (1..YearMonth.from(start).lengthOfMonth()).map { day ->
                val d = start.withDayOfMonth(day)
                BarDatum(day.toString(), current.filter { it.localDate == d }.sumOf { it.amount })
            }
            PeriodTab.Year -> (1..12).map { month ->
                val sum = current.filter { it.localDate.monthValue == month }.sumOf { it.amount }
                BarDatum(java.time.Month.of(month).name.take(3), sum)
            }
        }

        val grouped = current.groupBy { it.localDate }.toSortedMap(compareByDescending { it })

        return ExpenseUiState(
            period = period,
            offset = offset,
            periodLabel = label,
            totalAmount = total,
            expenseCount = current.size,
            dailyAverage = total / days,
            percentChange = pctChange,
            chartBars = bars,
            categoryBreakdown = breakdown,
            groupedExpenses = grouped,
            allExpenses = all,
            darkMode = dark
        )
    }

    private data class RangeInfo(
        val start: LocalDate,
        val end: LocalDate,
        val prevStart: LocalDate,
        val prevEnd: LocalDate,
        val label: String
    )

    private fun computeRange(today: LocalDate, period: PeriodTab, offset: Int): RangeInfo =
        when (period) {
            PeriodTab.Today -> {
                val d = today.plusDays(offset.toLong())
                RangeInfo(d, d, d.minusDays(1), d.minusDays(1), d.format(DateTimeFormatter.ofPattern("d MMM yyyy")))
            }
            PeriodTab.Week -> {
                val mon = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).plusWeeks(offset.toLong())
                val sun = mon.plusDays(6)
                val fmt = DateTimeFormatter.ofPattern("d MMM")
                RangeInfo(mon, sun, mon.minusWeeks(1), sun.minusWeeks(1), "${mon.format(fmt)} – ${sun.format(fmt)}")
            }
            PeriodTab.Month -> {
                val ym = YearMonth.from(today).plusMonths(offset.toLong())
                val prev = ym.minusMonths(1)
                RangeInfo(
                    ym.atDay(1), ym.atEndOfMonth(),
                    prev.atDay(1), prev.atEndOfMonth(),
                    ym.format(DateTimeFormatter.ofPattern("MMMM yyyy"))
                )
            }
            PeriodTab.Year -> {
                val year = today.year + offset
                RangeInfo(
                    LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31),
                    LocalDate.of(year - 1, 1, 1), LocalDate.of(year - 1, 12, 31),
                    year.toString()
                )
            }
        }

    class Factory(private val dao: ExpenseDao) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ExpenseViewModel(dao) as T
    }
}
