package com.splitz.expense.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.splitz.expense.dto.CreateExpenseRequest;
import com.splitz.expense.dto.ExpenseDTO;
import com.splitz.expense.dto.SplitRequest;
import com.splitz.expense.dto.UpdateExpenseRequest;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.governance.GroupGovernance;
import com.splitz.expense.mapper.ExpenseMapper;
import com.splitz.expense.mapper.ExpenseMapperImpl;
import com.splitz.expense.mapper.ExpenseSplitMapperImpl;
import com.splitz.expense.model.Category;
import com.splitz.expense.model.Expense;
import com.splitz.expense.model.ExpenseSplit;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.SplitType;
import com.splitz.expense.repository.CategoryRepository;
import com.splitz.expense.repository.ExpenseRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ExpenseServiceTest {

  @Mock private ExpenseRepository expenseRepository;

  @Mock private GroupRepository groupRepository;

  @Mock private GroupMemberRepository groupMemberRepository;

  @Mock private CategoryRepository categoryRepository;

  @Spy private ExpenseMapper expenseMapper = new ExpenseMapperImpl(new ExpenseSplitMapperImpl());

  @Spy
  private com.splitz.expense.calculator.ExpenseSplitEngine expenseSplitEngine =
      new com.splitz.expense.calculator.DefaultExpenseSplitEngine();

  @Mock private SharedSecurityAuthorizer splitzAuthorizer;

  @Mock private GroupGovernance groupGovernance;

  @Mock private com.splitz.expense.activity.ExpenseActivityLogEngine expenseActivityLogEngine;

  @InjectMocks private ExpenseService expenseService;

  private Group group;
  private Category category;
  private Expense expense;
  private ExpenseDTO expenseDTO;

  @BeforeEach
  void setUp() {
    group = Group.builder().id(1L).name("Test Group").build();
    category = Category.builder().id(1L).name("Food").build();
    expense =
        Expense.builder()
            .id(1L)
            .group(group)
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .category(category)
            .splits(
                new java.util.ArrayList<>(
                    List.of(
                        ExpenseSplit.builder()
                            .userId(100L)
                            .splitType(SplitType.EQUAL)
                            .shareAmount(new BigDecimal("60.00"))
                            .build())))
            .build();
    expenseDTO =
        ExpenseDTO.builder()
            .id(1L)
            .groupId(1L)
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .categoryId(1L)
            .build();
    lenient().when(splitzAuthorizer.isAdmin()).thenReturn(false);
    lenient()
        .when(groupMemberRepository.existsByGroupIdAndUserId(eq(1L), anyLong()))
        .thenReturn(true);
  }

  @Test
  void createExpense_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .categoryId(1L)
            .splitType(SplitType.EQUAL)
            .splits(List.of(SplitRequest.builder().userId(100L).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(categoryRepository.findById(1L)).thenReturn(Optional.of(category));
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    assertEquals("Dinner", result.getDescription());
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_EqualSplit_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build(),
                    SplitRequest.builder().userId(102L).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_ExactSplit_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .splitType(SplitType.EXACT)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("30.00")).build(),
                    SplitRequest.builder().userId(101L).splitValue(new BigDecimal("20.00")).build(),
                    SplitRequest.builder()
                        .userId(102L)
                        .splitValue(new BigDecimal("10.00"))
                        .build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_ExactSplit_InvalidSum_ThrowsException() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .splitType(SplitType.EXACT)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("30.00")).build(),
                    SplitRequest.builder()
                        .userId(101L)
                        .splitValue(new BigDecimal("20.00"))
                        .build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);

    assertThrows(
        IllegalArgumentException.class, () -> expenseService.createExpense(1L, request, 100L));
  }

  @Test
  void createExpense_PercentageSplit_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.PERCENTAGE)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("50.00")).build(),
                    SplitRequest.builder().userId(101L).splitValue(new BigDecimal("30.00")).build(),
                    SplitRequest.builder()
                        .userId(102L)
                        .splitValue(new BigDecimal("20.00"))
                        .build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_PercentageSplit_InvalidSum_ThrowsException() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.PERCENTAGE)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("50.00")).build(),
                    SplitRequest.builder()
                        .userId(101L)
                        .splitValue(new BigDecimal("40.00"))
                        .build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);

    assertThrows(
        IllegalArgumentException.class, () -> expenseService.createExpense(1L, request, 100L));
  }

  @Test
  void createExpense_SharesSplit_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.SHARES)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("2")).build(),
                    SplitRequest.builder().userId(101L).splitValue(new BigDecimal("1")).build(),
                    SplitRequest.builder().userId(102L).splitValue(new BigDecimal("1")).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_SharesSplit_ZeroShares_ThrowsException() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.SHARES)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("0")).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);

    assertThrows(
        IllegalArgumentException.class, () -> expenseService.createExpense(1L, request, 100L));
  }

  @Test
  void createExpense_AdjustmentSplit_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.ADJUSTMENT)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("10.00")).build(),
                    SplitRequest.builder()
                        .userId(101L)
                        .splitValue(new BigDecimal("-10.00"))
                        .build(),
                    SplitRequest.builder().userId(102L).splitValue(new BigDecimal("0.00")).build(),
                    SplitRequest.builder().userId(103L).splitValue(null).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.createExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void createExpense_AdjustmentSplit_InvalidSum_ThrowsException() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.ADJUSTMENT)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).splitValue(new BigDecimal("10.00")).build(),
                    SplitRequest.builder().userId(101L).splitValue(new BigDecimal("5.00")).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);

    assertThrows(
        IllegalArgumentException.class, () -> expenseService.createExpense(1L, request, 100L));
  }

  @Test
  void createExpense_EqualSplit_Rounding_Success() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Rounding Test")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build(),
                    SplitRequest.builder().userId(102L).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class)))
        .thenAnswer(
            invocation -> {
              Expense savedExpense = invocation.getArgument(0);
              assertEquals(3, savedExpense.getSplits().size());
              BigDecimal sum =
                  savedExpense.getSplits().stream()
                      .map(ExpenseSplit::getShareAmount)
                      .reduce(BigDecimal.ZERO, BigDecimal::add);
              assertEquals(new BigDecimal("100.00"), sum);
              // First person should get 33.34, others 33.33
              assertEquals(
                  new BigDecimal("33.34"), savedExpense.getSplits().get(0).getShareAmount());
              assertEquals(
                  new BigDecimal("33.33"), savedExpense.getSplits().get(1).getShareAmount());
              assertEquals(
                  new BigDecimal("33.33"), savedExpense.getSplits().get(2).getShareAmount());
              return savedExpense;
            });
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    expenseService.createExpense(1L, request, 100L);
  }

  @Test
  void createExpense_GroupNotFound_ThrowsException() {
    CreateExpenseRequest request = CreateExpenseRequest.builder().build();
    when(groupRepository.findById(1L)).thenReturn(Optional.empty());

    assertThrows(
        ResourceNotFoundException.class, () -> expenseService.createExpense(1L, request, 100L));
  }

  @Test
  void createExpense_NotGroupMember_ThrowsException() {
    CreateExpenseRequest request = CreateExpenseRequest.builder().paidBy(100L).build();
    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    // Payer 100L is NOT member
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(false);

    assertThrows(
        IllegalArgumentException.class, () -> expenseService.createExpense(1L, request, 101L));
  }

  @Test
  void createExpense_RequesterNotMember_ThrowsException() {
    CreateExpenseRequest request = CreateExpenseRequest.builder().build();
    doThrow(new UnauthorizedException("Only group members can create expenses"))
        .when(groupGovernance)
        .assertIsMember(1L, 101L);

    assertThrows(
        UnauthorizedException.class, () -> expenseService.createExpense(1L, request, 101L));
  }

  @Test
  void getExpense_Success() {
    ExpenseSplit split =
        ExpenseSplit.builder()
            .id(1L)
            .expense(expense)
            .userId(100L)
            .shareAmount(new BigDecimal("60.00"))
            .build();
    expense.setSplits(List.of(split));

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.getExpense(1L, 100L);

    assertNotNull(result);
    assertEquals(1L, result.getId());
  }

  @Test
  void getExpensesByGroup_Success() {
    when(groupRepository.existsById(1L)).thenReturn(true);
    when(expenseRepository.findByGroupId(1L)).thenReturn(List.of(expense));
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    List<ExpenseDTO> result = expenseService.getExpensesByGroup(1L, 100L);

    assertFalse(result.isEmpty());
    assertEquals(1, result.size());
  }

  @Test
  void updateExpense_Success() {
    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder()
            .description("Updated Dinner")
            .amount(new BigDecimal("70.00"))
            .build();

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    // Mocking current user as creator (100L)
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.updateExpense(1L, request, 100L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void updateExpense_OmittedFieldsAndUnchangedCategory_RetainExistingValues() {
    expense.setCurrency("USD");
    expense.setExpenseDate(LocalDate.of(2026, 1, 1));
    expense.setNotes("Original notes");
    expense.setReceiptUrl("https://example.com/original-receipt");
    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder().description("Updated Dinner").categoryId(1L).build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    expenseService.updateExpense(1L, request, 100L);

    assertEquals("Updated Dinner", expense.getDescription());
    assertEquals(new BigDecimal("60.00"), expense.getAmount());
    assertEquals("USD", expense.getCurrency());
    assertEquals(100L, expense.getPaidBy());
    assertEquals(category, expense.getCategory());
    assertEquals(LocalDate.of(2026, 1, 1), expense.getExpenseDate());
    assertEquals("Original notes", expense.getNotes());
    assertEquals("https://example.com/original-receipt", expense.getReceiptUrl());
    verifyNoInteractions(categoryRepository, groupMemberRepository);
  }

  @Test
  void updateExpense_AllFields_UpdatesValuesAndLogsOriginalSnapshot() {
    expense.setCurrency("USD");
    expense.setExpenseDate(LocalDate.of(2026, 1, 1));
    expense.setNotes("Original notes");
    expense.setReceiptUrl("https://example.com/original-receipt");
    Category updatedCategory = Category.builder().id(2L).name("Travel").build();
    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder()
            .description("Updated Dinner")
            .amount(new BigDecimal("90.00"))
            .currency("EUR")
            .paidBy(101L)
            .categoryId(2L)
            .expenseDate(LocalDate.of(2026, 2, 1))
            .notes("")
            .receiptUrl("https://example.com/updated-receipt")
            .build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(categoryRepository.findById(2L)).thenReturn(Optional.of(updatedCategory));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 101L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    expenseService.updateExpense(1L, request, 100L);

    assertEquals("Updated Dinner", expense.getDescription());
    assertEquals(new BigDecimal("90.00"), expense.getAmount());
    assertEquals("EUR", expense.getCurrency());
    assertEquals(101L, expense.getPaidBy());
    assertEquals(updatedCategory, expense.getCategory());
    assertEquals(LocalDate.of(2026, 2, 1), expense.getExpenseDate());
    assertEquals("", expense.getNotes());
    assertEquals("https://example.com/updated-receipt", expense.getReceiptUrl());
    assertEquals(100L, expense.getLastModifiedBy());
    ArgumentCaptor<Expense> originalCaptor = ArgumentCaptor.forClass(Expense.class);
    verify(expenseActivityLogEngine)
        .recordUpdated(
            originalCaptor.capture(),
            org.mockito.ArgumentMatchers.eq(expense),
            org.mockito.ArgumentMatchers.eq(com.splitz.expense.activity.SplitChange.RECALCULATED),
            org.mockito.ArgumentMatchers.eq(100L));
    Expense original = originalCaptor.getValue();
    assertEquals("Dinner", original.getDescription());
    assertEquals(new BigDecimal("60.00"), original.getAmount());
    assertEquals("USD", original.getCurrency());
    assertEquals(100L, original.getPaidBy());
    assertEquals(category, original.getCategory());
    assertEquals(LocalDate.of(2026, 1, 1), original.getExpenseDate());
    assertEquals("Original notes", original.getNotes());
    assertEquals("https://example.com/original-receipt", original.getReceiptUrl());
    verify(groupGovernance).assertCanEditExpense(1L, 100L, 100L);
  }

  @Test
  void updateExpense_NonMemberPayer_RejectsBeforeSaving() {
    UpdateExpenseRequest request = UpdateExpenseRequest.builder().paidBy(101L).build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 101L)).thenReturn(false);

    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class, () -> expenseService.updateExpense(1L, request, 100L));

    assertEquals("Payer must be a member of the group", exception.getMessage());
    verify(expenseRepository, never()).save(any(Expense.class));
    verifyNoInteractions(expenseActivityLogEngine);
  }

  @Test
  void updateExpense_WithSplits_Success() {
    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder()
            .description("Updated Dinner")
            .amount(new BigDecimal("100.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build()))
            .build();

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseRepository.save(any(Expense.class)))
        .thenAnswer(
            invocation -> {
              Expense savedExpense = invocation.getArgument(0);
              assertEquals(new BigDecimal("100.00"), savedExpense.getAmount());
              assertEquals(2, savedExpense.getSplits().size());
              assertEquals(100L, savedExpense.getLastModifiedBy());
              return savedExpense;
            });
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    expenseService.updateExpense(1L, request, 100L);

    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void updateExpense_AmountOnly_RecalculatesSplits() {
    // Current expense is 60.00, let's say it has 2 equal splits of 30.00
    ExpenseSplit split1 =
        ExpenseSplit.builder()
            .userId(100L)
            .splitType(SplitType.EQUAL)
            .shareAmount(new BigDecimal("30.00"))
            .build();
    ExpenseSplit split2 =
        ExpenseSplit.builder()
            .userId(101L)
            .splitType(SplitType.EQUAL)
            .shareAmount(new BigDecimal("30.00"))
            .build();
    expense.setSplits(new java.util.ArrayList<>(List.of(split1, split2)));

    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder().amount(new BigDecimal("100.00")).build();

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseRepository.save(any(Expense.class)))
        .thenAnswer(
            invocation -> {
              Expense savedExpense = invocation.getArgument(0);
              assertEquals(new BigDecimal("100.00"), savedExpense.getAmount());
              assertEquals(2, savedExpense.getSplits().size());
              // Each split should now be 50.00
              assertEquals(
                  new BigDecimal("50.00"), savedExpense.getSplits().get(0).getShareAmount());
              assertEquals(
                  new BigDecimal("50.00"), savedExpense.getSplits().get(1).getShareAmount());
              return savedExpense;
            });
    when(expenseMapper.toDTO(any(Expense.class))).thenReturn(expenseDTO);

    expenseService.updateExpense(1L, request, 100L);

    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void updateExpense_AdminSuccess() {
    UpdateExpenseRequest request =
        UpdateExpenseRequest.builder().description("Admin Update").build();

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    ExpenseDTO result = expenseService.updateExpense(1L, request, 101L);

    assertNotNull(result);
    verify(expenseRepository).save(any(Expense.class));
  }

  @Test
  void updateExpense_NotFound_ThrowsException() {
    UpdateExpenseRequest request = UpdateExpenseRequest.builder().build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.empty());

    assertThrows(
        ResourceNotFoundException.class, () -> expenseService.updateExpense(1L, request, 100L));
  }

  @Test
  void updateExpense_CategoryNotFound_ThrowsException() {
    UpdateExpenseRequest request = UpdateExpenseRequest.builder().categoryId(99L).build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(categoryRepository.findById(99L)).thenReturn(Optional.empty());

    assertThrows(
        ResourceNotFoundException.class, () -> expenseService.updateExpense(1L, request, 100L));
  }

  @Test
  void updateExpense_NotAuthorized_ThrowsException() {
    UpdateExpenseRequest request = UpdateExpenseRequest.builder().build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    doThrow(
            new UnauthorizedException(
                "Only the expense creator or a group admin can modify/delete the expense"))
        .when(groupGovernance)
        .assertCanEditExpense(any(), any(), any());

    assertThrows(
        UnauthorizedException.class, () -> expenseService.updateExpense(1L, request, 101L));
  }

  @Test
  void updateExpense_UserNotMember_ThrowsException() {
    UpdateExpenseRequest request = UpdateExpenseRequest.builder().build();
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    doThrow(new UnauthorizedException("You are not a member of this group"))
        .when(groupGovernance)
        .assertCanEditExpense(any(), any(), any());

    assertThrows(
        UnauthorizedException.class, () -> expenseService.updateExpense(1L, request, 101L));
  }

  @Test
  void deleteExpense_Success() {
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));

    expenseService.deleteExpense(1L, 100L);

    verify(expenseRepository).delete(expense);
  }

  @Test
  void deleteExpense_Collaborative_Success() {
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));

    expenseService.deleteExpense(1L, 101L);

    verify(expenseRepository).delete(expense);
  }

  @Test
  void deleteExpense_NotFound_ThrowsException() {
    when(expenseRepository.findById(1L)).thenReturn(Optional.empty());

    assertThrows(ResourceNotFoundException.class, () -> expenseService.deleteExpense(1L, 100L));
  }

  @Test
  void getExpense_NotFound_ThrowsException() {
    when(expenseRepository.findById(1L)).thenReturn(Optional.empty());

    assertThrows(ResourceNotFoundException.class, () -> expenseService.getExpense(1L, 100L));
  }

  @Test
  void getExpensesByGroup_GroupNotFound_ThrowsException() {
    when(groupRepository.existsById(1L)).thenReturn(false);

    assertThrows(
        ResourceNotFoundException.class, () -> expenseService.getExpensesByGroup(1L, 100L));
  }

  @Test
  void getExpensesByGroupIds_Success() {
    List<Long> groupIds = Arrays.asList(1L, 2L);
    Group group2 = Group.builder().id(2L).name("Group 2").build();
    when(groupMemberRepository.findByUserId(100L))
        .thenReturn(
            List.of(
                GroupMember.builder().group(group).build(),
                GroupMember.builder().group(group2).build()));
    when(expenseRepository.findByGroupIdIn(groupIds)).thenReturn(List.of(expense));
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    List<ExpenseDTO> result = expenseService.getExpensesByGroupIds(groupIds, 100L);

    assertFalse(result.isEmpty());
    assertEquals(1, result.size());
  }

  @Test
  void getExpensesByGroupIds_PartialAccess_ThrowsUnauthorizedException() {
    List<Long> groupIds = Arrays.asList(1L, 2L);
    when(splitzAuthorizer.isAdmin()).thenReturn(false);
    when(groupMemberRepository.findByUserId(100L))
        .thenReturn(List.of(GroupMember.builder().group(group).build())); // Only belongs to group 1

    assertThrows(
        com.splitz.expense.exception.UnauthorizedException.class,
        () -> expenseService.getExpensesByGroupIds(groupIds, 100L));
  }

  @Test
  void createExpense_LogsActivity() {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("60.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(List.of(SplitRequest.builder().userId(100L).build()))
            .build();

    when(groupRepository.findById(1L)).thenReturn(Optional.of(group));
    when(groupMemberRepository.existsByGroupIdAndUserId(1L, 100L)).thenReturn(true);
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    expenseService.createExpense(1L, request, 100L);

    verify(expenseActivityLogEngine).recordCreated(any(), org.mockito.ArgumentMatchers.eq(100L));
  }

  @Test
  void deleteExpense_LogsActivity() {
    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));

    expenseService.deleteExpense(1L, 100L);

    verify(expenseActivityLogEngine).recordDeleted(any(), org.mockito.ArgumentMatchers.eq(100L));
  }

  @Test
  void updateExpense_LogsActivityWithDiff() {
    com.splitz.expense.dto.UpdateExpenseRequest request =
        com.splitz.expense.dto.UpdateExpenseRequest.builder()
            .description("Updated Dinner")
            .amount(new BigDecimal("100.00"))
            .build();

    when(expenseRepository.findById(1L)).thenReturn(Optional.of(expense));
    when(expenseRepository.save(any(Expense.class))).thenReturn(expense);
    when(expenseMapper.toDTO(expense)).thenReturn(expenseDTO);

    expenseService.updateExpense(1L, request, 100L);

    ArgumentCaptor<Expense> oldCaptor = ArgumentCaptor.forClass(Expense.class);
    verify(expenseActivityLogEngine)
        .recordUpdated(
            oldCaptor.capture(),
            org.mockito.ArgumentMatchers.eq(expense),
            org.mockito.ArgumentMatchers.eq(com.splitz.expense.activity.SplitChange.RECALCULATED),
            org.mockito.ArgumentMatchers.eq(100L));

    Expense oldExpense = oldCaptor.getValue();
    assertEquals("Dinner", oldExpense.getDescription());
    assertEquals(new BigDecimal("60.00"), oldExpense.getAmount());
  }
}
